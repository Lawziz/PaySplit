import { randomUUID } from "node:crypto";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { getVerificationProvider } from "@/lib/providers/region-router";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeDojahWidgetId } from "@/lib/kyc/dojah-widget";

const schema = z.object({
  identityType: z.enum(["bvn", "nin"]),
  consent: z.literal(true),
  consentVersion: z.string().min(1).max(32).default("kyc-consent-v1"),
});

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Select one identity type and accept the verification consent.");

  const { data: profile, error: profileError } = await auth.supabase
    .from("profiles")
    .select("country, phone, first_name, last_name, kyc_status")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (profileError) return badRequest("We could not load your profile. Refresh the page and try again.", 500);
  if (!profile?.country || !profile.phone?.trim()) {
    return badRequest("Add your country and phone number to your profile before starting verification.", 400);
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return badRequest("Identity verification is not configured yet. Please contact support.", 503);
  }

  const { data: latest, error: latestError } = await admin.from("kyc_verifications")
    .select("id, reference_id, identity_type, identifier_masked, identity_status, face_status, liveness_status, overall_status, attempt_count")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) return badRequest("We could not load your verification history. Please retry.", 500);
  if (profile.kyc_status === "approved") {
    return badRequest("Your identity verification is already approved.", 409);
  }
  const appId = process.env.DOJAH_APP_ID;
  if (!appId) return badRequest("Identity verification is not configured yet. Please contact support.", 503);
  if (latest?.overall_status === "in_progress" && latest.reference_id) {
    if (latest.identity_type !== parsed.data.identityType) {
      return badRequest("Resume the verification using its originally selected identity type.", 409);
    }
    const widgetId = normalizeDojahWidgetId(process.env.NEXT_PUBLIC_DOJAH_WIDGET_ID);
    const publicKey = process.env.NEXT_PUBLIC_DOJAH_PUBLIC_KEY || "";
    return Response.json({
      reference_id: latest.reference_id,
      app_id: appId,
      public_key: publicKey,
      widget_id: widgetId,
      fallback_mode: process.env.DOJAH_EASYONBOARD_TEST_MODE === "true" || !widgetId || !publicKey,
      verification: latest,
      user: {
        id: auth.user.id,
        email: auth.user.email || "",
        first_name: profile.first_name || "",
        last_name: profile.last_name || "",
        phone: profile.phone,
        country: profile.country,
      },
    });
  }
  if (latest && !["not_started", "rejected", "action_required", "reverification_required"].includes(latest.overall_status)) {
    return badRequest("Your current verification is still being processed. Check its status before retrying.", 409);
  }

  const { count: attempts, error: attemptsError } = await admin.from("kyc_audit_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", auth.user.id)
    .eq("event_type", "verification_started")
    .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (attemptsError) return badRequest("We could not validate the retry limit. Please try again.", 500);
  if ((attempts || 0) >= 5) return badRequest("You have reached the daily verification attempt limit. Please try again tomorrow.", 429);

  const referenceId = randomUUID();
  let provider;
  try {
    provider = getVerificationProvider(profile.country);
    await provider.startKyc({
      referenceId,
      country: profile.country,
      user: {
        id: auth.user.id,
        email: auth.user.email,
        firstName: profile.first_name,
        lastName: profile.last_name,
        phone: profile.phone,
      },
    });
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Verification is not available for your region.", 503);
  }

  const now = new Date().toISOString();
  const { data: verification, error: insertError } = await admin.from("kyc_verifications").insert({
    user_id: auth.user.id,
    reference_id: referenceId,
    provider_reference: referenceId,
    identity_type: parsed.data.identityType,
    identifier_ciphertext: null,
    identifier_masked: null,
    consent_version: parsed.data.consentVersion,
    consented_at: now,
    identity_status: "pending",
    face_status: "pending",
    liveness_status: "pending",
    overall_status: "in_progress",
    attempt_count: (latest?.attempt_count || 0) + 1,
  }).select("id, reference_id, overall_status").single();
  if (insertError || !verification) return badRequest("We could not create your secure verification session. Please retry.", 500);

  const { error: profileUpdateError } = await admin.from("profiles")
    .update({ kyc_status: "in_progress", updated_at: now })
    .eq("id", auth.user.id);
  if (profileUpdateError) return badRequest("Your verification session started, but we could not update your profile status.", 500);
  const { error: auditError } = await admin.from("kyc_audit_events").insert({
    user_id: auth.user.id,
    verification_id: verification.id,
    event_type: "verification_started",
    status: "in_progress",
    detail_code: "DOJAH_EASYONBOARD",
  });
  if (auditError) return badRequest("Your verification session started, but we could not record its audit event.", 500);

  const widgetId = normalizeDojahWidgetId(process.env.NEXT_PUBLIC_DOJAH_WIDGET_ID);
  const publicKey = process.env.NEXT_PUBLIC_DOJAH_PUBLIC_KEY || "";
  const sandboxFallback = process.env.DOJAH_EASYONBOARD_TEST_MODE === "true" || !widgetId || !publicKey;

  return Response.json({
    reference_id: referenceId,
    app_id: appId,
    public_key: publicKey,
    widget_id: widgetId,
    fallback_mode: sandboxFallback,
    verification,
    user: {
      id: auth.user.id,
      email: auth.user.email || "",
      first_name: profile.first_name || "",
      last_name: profile.last_name || "",
      phone: profile.phone,
      country: profile.country,
    },
  }, { status: 201 });
}

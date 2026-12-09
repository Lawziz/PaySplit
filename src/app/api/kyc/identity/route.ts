import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptKycIdentifier, maskIdentifier } from "@/lib/kyc/crypto";
import { lookupIdentity } from "@/lib/providers/kyc/dojah-adapter";

const schema = z.object({
  identityType: z.enum(["bvn", "nin"]),
  identifier: z.string().trim(),
  consent: z.literal(true),
  consentVersion: z.string().min(1).max(32).default("kyc-consent-v1"),
  referenceId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Select BVN or NIN, enter a valid number and accept verification consent.");
  const { identityType, identifier } = parsed.data;
  const normalized = identifier.replace(/\s|-/g, "");
  if (!/^\d{11}$/.test(normalized)) return badRequest(`${identityType.toUpperCase()} must contain exactly 11 digits.`);

  const { data: profile, error: profileError } = await auth.supabase.from("profiles")
    .select("country,phone,first_name,last_name,kyc_status")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (profileError) return badRequest("We could not load your profile. Refresh the page and try again.", 500);
  if (!profile?.country || !profile.phone?.trim()) return badRequest("Add your country and phone number before verifying your identity.");
  if (!["ng", "nigeria"].includes(profile.country.trim().toLowerCase())) {
    return badRequest("Nigeria BVN/NIN verification is only available when your residence country is Nigeria.");
  }

  let admin: ReturnType<typeof createAdminClient>;
  try { admin = createAdminClient(); } catch { return badRequest("Identity verification is not configured yet. Please contact support.", 503); }
  const { count: recentAttempts, error: attemptsError } = await admin.from("kyc_audit_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", auth.user.id)
    .in("event_type", ["identity_lookup", "verification_started"])
    .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (attemptsError) return badRequest("We could not validate the retry limit. Please try again.", 500);
  if ((recentAttempts || 0) >= 10) return badRequest("You have reached the daily identity verification attempt limit. Please try again tomorrow.", 429);

  let existing = null as null | { id: string; identity_type: string | null; identity_status: string; face_status: string; overall_status: string; attempt_count: number; reference_id: string | null };
  if (parsed.data.referenceId) {
    const { data, error } = await admin.from("kyc_verifications")
      .select("id,identity_type,identity_status,face_status,overall_status,attempt_count,reference_id")
      .eq("user_id", auth.user.id)
      .eq("reference_id", parsed.data.referenceId)
      .maybeSingle();
    if (error || !data) return badRequest("We could not find this verification session. Start a new verification.", 404);
    existing = data;
  } else {
    const { data, error } = await admin.from("kyc_verifications")
      .select("id,identity_type,identity_status,face_status,overall_status,attempt_count,reference_id")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return badRequest("We could not load your verification history. Please retry.", 500);
    existing = data;
  }
  if (profile.kyc_status === "approved" || (existing?.identity_status === "verified" && existing.face_status === "verified" && existing.overall_status === "approved")) {
    return Response.json({ ok: true, status: "approved", message: "Your identity verification is already approved." });
  }

  let provider;
  try { provider = await lookupIdentity(identityType, normalized); }
  catch (error) { return badRequest(error instanceof Error ? error.message : "Identity verification is temporarily unavailable.", 503); }
  if (!provider.ok) {
    await admin.from("kyc_audit_events").insert({
      user_id: auth.user.id,
      verification_id: existing?.id || null,
      event_type: "identity_lookup",
      status: provider.pending ? "action_required" : "rejected",
      detail_code: provider.pending ? "PROVIDER_UNAVAILABLE" : "IDENTITY_NOT_MATCHED",
    });
    if (provider.pending) return Response.json({ ok: false, status: "action_required", message: provider.message }, { status: 503 });
    return Response.json({ ok: false, status: "rejected", message: provider.message }, { status: 422 });
  }
  if (!provider.entity) return badRequest("The identity service returned an incomplete result. Please try again.", 503);

  const normalizedName = (value: unknown) => String(value || "").normalize("NFKD").replace(/[^a-z]/gi, "").toLowerCase();
  const providerFirst = provider.entity.first_name ?? provider.entity.firstname ?? provider.entity.firstName;
  const providerLast = provider.entity.last_name ?? provider.entity.surname ?? provider.entity.lastName;
  const nameDataAvailable = Boolean(profile.first_name && profile.last_name && providerFirst && providerLast);
  const nameMatches = nameDataAvailable
    && normalizedName(profile.first_name) === normalizedName(providerFirst)
    && normalizedName(profile.last_name) === normalizedName(providerLast);
  const now = new Date().toISOString();
  let encrypted: string;
  try { encrypted = encryptKycIdentifier(normalized); }
  catch { return badRequest("Secure identity storage is not configured. Please contact support.", 503); }
  const initialStatus = nameMatches ? "in_progress" : "pending_review";
  const values = {
    user_id: auth.user.id,
    identity_type: identityType,
    identifier_ciphertext: encrypted,
    identifier_masked: maskIdentifier(normalized),
    consent_version: parsed.data.consentVersion,
    consented_at: now,
    identity_status: nameMatches ? "verified" : "pending",
    face_status: "pending",
    liveness_status: "pending",
    overall_status: initialStatus,
    failure_code: nameMatches ? null : "NAME_MATCH_REVIEW",
    failure_message: nameMatches ? null : "Provider identity data requires a name match review.",
    attempt_count: (existing?.attempt_count || 0) + (existing?.overall_status === "in_progress" ? 0 : 1),
    updated_at: now,
  };
  let verificationId = existing?.id;
  let verification: Record<string, unknown> | null = null;
  if (existing && existing.reference_id === parsed.data.referenceId && parsed.data.referenceId) {
    const { data, error } = await admin.from("kyc_verifications").update(values)
      .eq("id", existing.id)
      .select("id,reference_id,identity_type,identifier_masked,identity_status,face_status,liveness_status,overall_status")
      .single();
    if (error) return badRequest("Your identity matched, but we could not save the verification record.", 500);
    verification = data;
  } else {
    const { data, error } = await admin.from("kyc_verifications").insert({
      ...values,
      provider_reference: parsed.data.referenceId || null,
      reference_id: parsed.data.referenceId || null,
    }).select("id,reference_id,identity_type,identifier_masked,identity_status,face_status,liveness_status,overall_status").single();
    if (error) return badRequest("Your identity matched, but we could not save the verification record.", 500);
    verification = data;
    verificationId = data.id;
  }

  const { error: profileUpdateError } = await admin.from("profiles")
    .update({ kyc_status: initialStatus, updated_at: now })
    .eq("id", auth.user.id);
  if (profileUpdateError) return badRequest("Your identity was checked, but we could not update verification status.", 500);
  const { error: auditError } = await admin.from("kyc_audit_events").insert({
    user_id: auth.user.id,
    verification_id: verificationId,
    event_type: "identity_lookup",
    status: nameMatches ? "verified" : "pending_review",
    detail_code: nameMatches ? `${identityType.toUpperCase()}_MATCHED` : "NAME_MATCH_REVIEW",
  });
  if (auditError) return badRequest("Your identity was checked, but we could not record the audit event.", 500);
  if (!nameMatches) {
    return Response.json({
      ok: false,
      status: "pending_review",
      verification,
      message: nameDataAvailable
        ? "Your identity number was found, but the name does not match your PaySplit profile exactly. Please check your registered name or contact support for review."
        : "Your identity record was found, but the provider did not return enough name details to complete an automatic match. Your verification requires review.",
    }, { status: 202 });
  }
  return Response.json({ ok: true, status: initialStatus, verification, message: "Identity details matched. Continue to face verification." });
}

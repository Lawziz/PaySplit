import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptKycIdentifier, maskIdentifier } from "@/lib/kyc/crypto";
import { lookupIdentity } from "@/lib/kyc/dojah";

const schema = z.object({
  identityType: z.enum(["bvn", "nin"]),
  identifier: z.string().trim(),
  consent: z.literal(true),
  consentVersion: z.string().min(1).max(32).default("kyc-consent-v1"),
});

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Select BVN or NIN, enter a valid number and accept the verification consent.");
  const { identityType, identifier } = parsed.data;
  const normalized = identifier.replace(/\s|-/g, "");
  if (identityType === "bvn" && !/^\d{11}$/.test(normalized)) return badRequest("BVN must contain exactly 11 digits.");
  if (identityType === "nin" && !/^\d{11}$/.test(normalized)) return badRequest("NIN must contain exactly 11 digits.");

  const { data: profile, error: profileError } = await auth.supabase.from("profiles").select("country, first_name, last_name").eq("id", auth.user.id).maybeSingle();
  if (profileError) return badRequest("We could not load your profile. Refresh the page and try again.", 500);
  if ((profile?.country || "NG").trim() !== "NG") return badRequest("Nigeria BVN/NIN verification is only available when your residence country is Nigeria.");

  let admin: ReturnType<typeof createAdminClient>;
  try { admin = createAdminClient(); } catch { return badRequest("Identity verification is not configured yet. Please contact support.", 503); }
  const { count: recentAttempts } = await admin.from("kyc_audit_events").select("id", { count: "exact", head: true }).eq("user_id", auth.user.id).eq("event_type", "identity_lookup").gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if ((recentAttempts || 0) >= 5) return badRequest("You have reached the daily identity verification attempt limit. Please try again tomorrow or contact support.", 429);
  const { data: existing } = await admin.from("kyc_verifications").select("id, identity_type, identifier_masked, identity_status, face_status, overall_status, attempt_count").eq("user_id", auth.user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (existing?.identity_status === "verified" && existing.face_status === "verified" && existing.overall_status === "approved") {
    return Response.json({ ok: true, status: "approved", message: "Your identity verification is already approved." });
  }

  let provider;
  try { provider = await lookupIdentity(identityType, normalized); }
  catch (error) { return badRequest(error instanceof Error ? error.message : "Identity verification is temporarily unavailable.", 503); }
  if (!provider.ok) {
    await admin.from("kyc_audit_events").insert({ user_id: auth.user.id, event_type: "identity_lookup", status: provider.pending ? "action_required" : "rejected", detail_code: provider.pending ? "PROVIDER_UNAVAILABLE" : "IDENTITY_NOT_MATCHED" });
    if (provider.pending) return Response.json({ ok: false, status: "action_required", message: provider.message }, { status: 503 });
    return Response.json({ ok: false, status: "rejected", message: provider.message }, { status: 422 });
  }

  const normalizedName = (value: unknown) => String(value || "").normalize("NFKD").replace(/[^a-z]/gi, "").toLowerCase();
  const providerFirst = provider.entity.first_name ?? provider.entity.firstname ?? provider.entity.firstName;
  const providerLast = provider.entity.last_name ?? provider.entity.surname ?? provider.entity.lastName;
  const nameDataAvailable = Boolean(profile?.first_name && profile?.last_name && providerFirst && providerLast);
  const nameMatches = nameDataAvailable && normalizedName(profile?.first_name) === normalizedName(providerFirst) && normalizedName(profile?.last_name) === normalizedName(providerLast);
  const now = new Date().toISOString();
  let encrypted: string;
  try { encrypted = encryptKycIdentifier(normalized); } catch { return badRequest("Secure identity storage is not configured. Please contact support.", 503); }
  const initialStatus = nameMatches ? "in_progress" : "pending_review";
  const { data: verification, error } = await admin.from("kyc_verifications").insert({
    user_id: auth.user.id,
    identity_type: identityType,
    identifier_ciphertext: encrypted,
    identifier_masked: maskIdentifier(normalized),
    consent_version: parsed.data.consentVersion,
    consented_at: now,
    identity_status: nameMatches ? "verified" : "pending",
    face_status: "not_started",
    liveness_status: process.env.DOJAH_LIVENESS_REQUIRED === "true" ? "pending" : "not_required",
    overall_status: initialStatus,
    failure_code: nameMatches ? null : "NAME_MATCH_REVIEW",
    failure_message: nameMatches ? null : "Provider identity data requires a name match review.",
    attempt_count: (existing?.attempt_count || 0) + 1,
  }).select("id, identity_type, identifier_masked, identity_status, face_status, liveness_status, overall_status").single();
  if (error || !verification) return badRequest("Your identity matched, but we could not save the verification record. Please contact support before retrying.", 500);

  await admin.from("profiles").update({ kyc_status: initialStatus, updated_at: now }).eq("id", auth.user.id);
  await admin.from("kyc_audit_events").insert({ user_id: auth.user.id, verification_id: verification.id, event_type: "identity_lookup", status: nameMatches ? "verified" : "pending_review", detail_code: nameMatches ? identityType.toUpperCase() + "_MATCHED" : "NAME_MATCH_REVIEW" });
  if (!nameMatches) return Response.json({ ok: false, status: "pending_review", verification, message: nameDataAvailable ? "Your identity number was found, but the name does not match your PaySplit profile exactly. Please check your registered name or contact support for review." : "Your identity record was found, but the provider did not return enough name details to complete an automatic match. Your verification requires review." }, { status: 202 });
  return Response.json({ ok: true, verification, message: "Identity details matched. Continue to face verification." });
}

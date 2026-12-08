import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptKycIdentifier } from "@/lib/kyc/crypto";
import { verifyFace } from "@/lib/kyc/dojah";

const schema = z.object({ verificationId: z.string().uuid(), image: z.string().min(100).max(5_000_000) });

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Capture a clear selfie before continuing.");
  const imageMatch = parsed.data.image.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!imageMatch) return badRequest("Use a JPEG, PNG or WebP camera image.");
  const imageBytes = Buffer.from(imageMatch[2], "base64");
  if (imageBytes.length > 3_000_000) return badRequest("Your photo is too large. Retake it with a smaller image.");

  let admin: ReturnType<typeof createAdminClient>;
  try { admin = createAdminClient(); } catch { return badRequest("Identity verification is not configured yet. Please contact support.", 503); }
  const { data: verification, error } = await admin.from("kyc_verifications").select("id,user_id,identity_type,identifier_ciphertext,identity_status,face_status,overall_status").eq("id", parsed.data.verificationId).eq("user_id", auth.user.id).single();
  if (error || !verification) return badRequest("We could not find this verification attempt. Restart identity verification.", 404);
  if (verification.identity_status !== "verified") return badRequest("Complete identity verification before taking your selfie.");
  let identifier: string;
  try { identifier = decryptKycIdentifier(verification.identifier_ciphertext); }
  catch { return badRequest("Your secure verification session could not be opened. Please contact support.", 500); }

  let result;
  try { result = await verifyFace(verification.identity_type, identifier, imageMatch[2]); }
  catch (err) { return badRequest(err instanceof Error ? err.message : "Face verification is unavailable.", 503); }
  if (!result.ok) {
    const status = result.pending ? "pending_review" : "failed";
    await admin.from("kyc_verifications").update({ face_status: status, overall_status: result.pending ? "pending_review" : "action_required", failure_code: result.pending ? "FACE_REVIEW_REQUIRED" : "FACE_MISMATCH", failure_message: result.message, updated_at: new Date().toISOString() }).eq("id", verification.id);
    await admin.from("profiles").update({ kyc_status: result.pending ? "pending_review" : "action_required", updated_at: new Date().toISOString() }).eq("id", auth.user.id);
    await admin.from("kyc_audit_events").insert({ user_id: auth.user.id, verification_id: verification.id, event_type: "face_match", status, detail_code: result.pending ? "PROVIDER_REVIEW" : "NO_MATCH" });
    return Response.json({ ok: false, status, message: result.message }, { status: result.pending ? 202 : 422 });
  }

  // Face match is not represented as liveness unless the configured provider has confirmed liveness.
  const livenessRequired = process.env.DOJAH_LIVENESS_REQUIRED === "true";
  const overall = livenessRequired ? "pending_review" : "approved";
  const livenessStatus = livenessRequired ? "pending_review" : "not_required";
  const now = new Date().toISOString();
  await admin.from("kyc_verifications").update({ face_status: "verified", liveness_status: livenessStatus, overall_status: overall, failure_code: null, failure_message: null, updated_at: now }).eq("id", verification.id);
  await admin.from("profiles").update({ kyc_status: overall, updated_at: now }).eq("id", auth.user.id);
  await admin.from("kyc_audit_events").insert({ user_id: auth.user.id, verification_id: verification.id, event_type: "face_match", status: "verified", detail_code: "FACE_MATCHED" });
  return Response.json({ ok: true, status: overall, message: livenessRequired ? "Your face matches your identity record. Liveness verification is awaiting provider confirmation." : "Your identity and face match have been verified." });
}

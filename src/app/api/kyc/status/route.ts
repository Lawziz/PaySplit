import { apiUser, badRequest } from "@/app/api/_utils";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const referenceId = new URL(request.url).searchParams.get("reference_id");
  if (!referenceId) return badRequest("A verification reference is required.");

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return badRequest("Verification status is temporarily unavailable.", 503);
  }
  const { data, error } = await admin.from("kyc_verifications")
    .select("id, reference_id, identity_type, identifier_masked, identity_status, face_status, liveness_status, overall_status, failure_code, updated_at")
    .eq("user_id", auth.user.id)
    .eq("reference_id", referenceId)
    .maybeSingle();
  if (error) return badRequest("We could not load your verification status.", 500);
  if (!data) return badRequest("Verification session not found.", 404);
  return Response.json({ verification: data });
}

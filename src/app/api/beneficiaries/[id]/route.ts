import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Invalid beneficiary ID.", 400);

  const { error } = await createAdminClient().rpc("archive_beneficiary", {
    p_user_id: auth.user.id,
    p_beneficiary_id: id,
  });
  if (error) {
    if (error.message.includes("BENEFICIARY_NOT_FOUND")) return badRequest("Beneficiary not found.", 404);
    if (error.message.includes("BENEFICIARY_HAS_PENDING_TRANSFERS")) {
      return badRequest("This beneficiary cannot be archived while a transfer is pending.", 409);
    }
    return badRequest("Could not archive beneficiary.", 500);
  }
  return NextResponse.json({ archived: true });
}

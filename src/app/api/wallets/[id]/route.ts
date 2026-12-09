import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { nairaToKobo } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  category: z.enum(["Savings", "Emergency", "Rent", "Bills", "Education", "Travel", "Investment", "Other"]).optional(),
  description: z.string().max(240).optional(),
  targetAmount: z.string().nullable().optional(),
  status: z.enum(["active", "archived"]).optional(),
}).refine((value) => Object.keys(value).length > 0, "Provide at least one wallet field to update.");

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Invalid wallet ID.", 400);
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid wallet update.");

  const { data: current, error: currentError } = await auth.supabase.from("wallets")
    .select("id,status")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (currentError) return badRequest("Could not load wallet.", 500);
  if (!current) return badRequest("Wallet not found.", 404);

  const changes: Record<string, unknown> = {};
  const input = parsed.data;
  if (input.name !== undefined) changes.name = input.name;
  if (input.category !== undefined) changes.category = input.category;
  if (input.description !== undefined) changes.description = input.description || null;
  if (input.targetAmount !== undefined) {
    if (input.targetAmount === null || input.targetAmount.trim() === "") {
      changes.targetKobo = null;
    } else {
      try {
        const amountKobo = nairaToKobo(input.targetAmount);
        if (amountKobo < 1) return badRequest("Wallet goal must be greater than zero.");
        changes.targetKobo = amountKobo;
      } catch (error) {
        return badRequest(error instanceof Error ? error.message : "Invalid wallet goal.");
      }
    }
  }

  const { data, error } = await createAdminClient().rpc("set_wallet_state", {
    p_user_id: auth.user.id,
    p_wallet_id: id,
    p_status: input.status || current.status,
    p_changes: changes,
  });
  if (error) {
    if (error.message.includes("WALLET_HAS_FUNDS")) return badRequest("Move all wallet funds to your salary account before archiving it.", 409);
    if (error.message.includes("WALLET_NOT_FOUND")) return badRequest("Wallet not found.", 404);
    return badRequest("Could not update wallet.", 500);
  }
  return NextResponse.json({ data });
}

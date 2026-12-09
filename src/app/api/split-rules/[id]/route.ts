import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { parseSplitRuleValue } from "@/lib/domain/split-rule-input";
import { EligibilityError, requireApprovedKyc } from "@/lib/guards/eligibility";
import { createAdminClient } from "@/lib/supabase/admin";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  method: z.enum(["fixed", "percentage"]).optional(),
  value: z.union([z.string(), z.number()]).optional(),
  priority: z.coerce.number().int().min(1).max(10).optional(),
  status: z.enum(["active", "paused"]).optional(),
}).refine((value) => Object.keys(value).length > 0, "Provide at least one rule field to update.");

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Invalid split rule ID.", 400);
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid rule update.");

  const { data: current, error: currentError } = await auth.supabase.from("split_rules")
    .select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status")
    .eq("id", id).eq("user_id", auth.user.id).maybeSingle();
  if (currentError) return badRequest("Could not load split rule.", 500);
  if (!current || current.status === "archived") return badRequest("Split rule not found.", 404);

  const input = parsed.data;
  if (input.status === "active" && current.status !== "active") {
    try {
      await requireApprovedKyc(auth.user.id);
    } catch (error) {
      if (error instanceof EligibilityError) return badRequest(error.message, 403);
      return badRequest("Could not verify KYC eligibility.", 500);
    }

    const table = current.destination_type === "wallet" ? "wallets" : "beneficiaries";
    let destinationQuery = auth.supabase.from(table).select("id").eq("id", current.destination_id).eq("user_id", auth.user.id);
    destinationQuery = current.destination_type === "wallet"
      ? destinationQuery.eq("status", "active").is("archived_at", null)
      : destinationQuery.eq("verification_status", "verified").is("archived_at", null);
    const { data: destination, error: destinationError } = await destinationQuery.maybeSingle();
    if (destinationError || !destination) return badRequest("Reactivate the destination and verify it before activating this rule.", 409);
  }

  const changes: Record<string, string | number> = {};
  if (input.name !== undefined) changes.name = input.name;
  if (input.priority !== undefined) changes.priority = input.priority;
  if (input.status !== undefined) changes.status = input.status;
  if (input.method !== undefined && input.method !== current.allocation_method && input.value === undefined) {
    return badRequest("Provide a new allocation value when changing the rule method.");
  }
  if (input.value !== undefined) {
    const method = input.method || current.allocation_method;
    try {
      changes.allocation_method = method;
      changes.allocation_value = parseSplitRuleValue(method, input.value);
    } catch (error) {
      return badRequest(error instanceof Error ? error.message : "Invalid allocation value.");
    }
  }

  const { data, error } = await createAdminClient().from("split_rules").update({
    ...changes,
    updated_at: new Date().toISOString(),
  }).eq("id", id).eq("user_id", auth.user.id).select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status").single();
  if (error?.code === "23505") return badRequest("This destination already has another split rule.", 409);
  if (error) return badRequest("Could not update split rule.", 500);
  return NextResponse.json({ data });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Invalid split rule ID.", 400);
  const { data, error } = await createAdminClient().from("split_rules").update({
    status: "archived",
    updated_at: new Date().toISOString(),
  }).eq("id", id).eq("user_id", auth.user.id).neq("status", "archived").select("id").maybeSingle();
  if (error) return badRequest("Could not delete split rule.", 500);
  if (!data) return badRequest("Split rule not found.", 404);
  return NextResponse.json({ archived: true });
}

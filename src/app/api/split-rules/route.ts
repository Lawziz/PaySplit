import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { parseSplitRuleValue } from "@/lib/domain/split-rule-input";

const schema = z.object({
  name: z.string().trim().min(1).max(60),
  destinationType: z.enum(["wallet", "beneficiary"]),
  destinationId: z.string().uuid(),
  method: z.enum(["fixed", "percentage"]),
  value: z.union([z.string(), z.number()]),
  priority: z.coerce.number().int().min(1).max(10),
});

export async function GET() {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.supabase.from("split_rules").select("*")
    .eq("user_id", auth.user.id)
    .neq("status", "archived")
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) return badRequest("Could not load split rules.", 500);
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid rule.");

  const input = parsed.data;
  let allocationValue: number | string;
  try {
    allocationValue = parseSplitRuleValue(input.method, input.value);
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Invalid allocation value.");
  }

  const table = input.destinationType === "wallet" ? "wallets" : "beneficiaries";
  let destinationQuery = auth.supabase.from(table).select("id").eq("id", input.destinationId).eq("user_id", auth.user.id);
  destinationQuery = input.destinationType === "wallet"
    ? destinationQuery.eq("status", "active").is("archived_at", null)
    : destinationQuery.eq("verification_status", "verified").is("archived_at", null);
  const { data: destination, error: destinationError } = await destinationQuery.maybeSingle();
  if (destinationError || !destination) return badRequest("Choose an active, verified destination that belongs to your account.");

  const { data: existing, error: existingError } = await auth.supabase.from("split_rules").select("id")
    .eq("user_id", auth.user.id)
    .eq("destination_type", input.destinationType)
    .eq("destination_id", input.destinationId)
    .neq("status", "archived")
    .maybeSingle();
  if (existingError) return badRequest("Could not check for an existing rule.", 500);
  if (existing) return badRequest("This destination already has a split rule. Reconfigure the existing rule instead.", 409);

  const { data, error } = await auth.supabase.from("split_rules").insert({
    user_id: auth.user.id,
    name: input.name,
    destination_type: input.destinationType,
    destination_id: input.destinationId,
    allocation_method: input.method,
    allocation_value: allocationValue,
    priority: input.priority,
  }).select("id").single();
  if (error?.code === "23505") return badRequest("This destination already has a split rule.", 409);
  if (error) return badRequest("Could not save split rule.", 500);
  return NextResponse.json({ id: data.id }, { status: 201 });
}

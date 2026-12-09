import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { nairaToKobo } from "@/lib/money";

const walletSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(["Savings", "Emergency", "Rent", "Bills", "Education", "Travel", "Investment", "Other"]).default("Other"),
  description: z.string().max(240).optional().default(""),
  targetAmount: z.string().optional().default(""),
});

export async function GET() {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.supabase.from("wallets")
    .select("id,name,category,description,target_kobo,status,created_at")
    .eq("user_id", auth.user.id)
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (error) return badRequest("Could not load wallets.", 500);
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = walletSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid wallet.");

  let targetKobo: number | null = null;
  if (parsed.data.targetAmount.trim()) {
    try {
      targetKobo = nairaToKobo(parsed.data.targetAmount);
      if (targetKobo < 1) return badRequest("Wallet goal must be greater than zero.");
    } catch (error) {
      return badRequest(error instanceof Error ? error.message : "Invalid wallet goal.");
    }
  }

  const { data, error } = await auth.supabase.from("wallets").insert({
    user_id: auth.user.id,
    name: parsed.data.name,
    category: parsed.data.category,
    description: parsed.data.description || null,
    target_kobo: targetKobo,
  }).select("id,name,category,description,target_kobo,status,created_at").single();
  if (error) return badRequest("Could not create wallet.", 500);
  return NextResponse.json({ data }, { status: 201 });
}

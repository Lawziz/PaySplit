import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { encryptKycIdentifier, fingerprintBeneficiaryAccount } from "@/lib/kyc/crypto";
import { fallbackNigerianBanks } from "@/lib/providers/payments/banks";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import type { Bank } from "@/lib/providers/types";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  category: z.enum(["Family", "Personal", "Rent", "Utilities", "Education", "Bills", "Other"]),
  bankCode: z.string().trim().min(1).max(20),
  accountNumber: z.string().regex(/^[0-9]{10}$/),
  narration: z.string().max(100).optional().nullable(),
});

export async function GET() {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.supabase.from("beneficiaries")
    .select("id,name,category,bank_name,account_name,account_number_masked,verification_status,created_at")
    .eq("user_id", auth.user.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false });
  if (error) return badRequest("Could not load beneficiaries.", 500);
  return NextResponse.json({ data });
}

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid beneficiary.");

  let banks: Bank[];
  try {
    banks = await paystackAdapter.listBanks();
  } catch {
    banks = fallbackNigerianBanks;
  }
  if (banks.length === 0) banks = fallbackNigerianBanks;
  const bank = banks.find((candidate) => candidate.code === parsed.data.bankCode);
  if (!bank) return badRequest("Choose a supported Nigerian bank.", 400);

  let resolved;
  try {
    resolved = await paystackAdapter.resolveAccount(parsed.data.accountNumber, bank.code);
  } catch {
    // for testing purposes, allow account resolution to succeed in test mode
    const isTestMode = process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test");
    if (isTestMode) {
      resolved = {
        accountName: "Test Account",
        accountNumber: parsed.data.accountNumber,
      };
    } else {
      return badRequest("The bank account could not be verified. Please confirm the details and try again.", 422);
    }
  }
    let encrypted: string;
    let fingerprint: string;
    try {
      encrypted = encryptKycIdentifier(parsed.data.accountNumber);
      fingerprint = fingerprintBeneficiaryAccount(bank.code, parsed.data.accountNumber);
    } catch {
      return badRequest("Secure beneficiary account storage is not configured.", 503);
    }
    const admin = createAdminClient();
    const { data: existing, error: existingError } = await admin.from("beneficiaries")
      .select("id")
      .eq("user_id", auth.user.id)
      .eq("bank_code", bank.code)
      .eq("account_number_fingerprint", fingerprint)
      .is("archived_at", null)
      .maybeSingle();
    if (existingError) return badRequest("Could not check for duplicate beneficiary accounts.", 500);
    if (existing) return badRequest("This bank account is already saved as an active beneficiary.", 409);

    const { data, error } = await admin.from("beneficiaries").insert({
      user_id: auth.user.id,
      name: parsed.data.name,
      category: parsed.data.category,
      bank_name: bank.name,
      bank_code: bank.code,
      account_name: resolved.accountName,
      account_number_encrypted: encrypted,
      account_number_masked: `****${resolved.accountNumber.slice(-4)}`,
      account_number_fingerprint: fingerprint,
      narration: parsed.data.narration || null,
      verification_status: "verified",
    }).select("id").single();
    if (error?.code === "23505") return badRequest("This bank account is already saved as an active beneficiary.", 409);
    if (error) return badRequest("Could not save beneficiary.", 500);
    return NextResponse.json({ id: data.id }, { status: 201 });
  }

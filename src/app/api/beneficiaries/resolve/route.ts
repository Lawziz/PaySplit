import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { fallbackNigerianBanks } from "@/lib/providers/payments/banks";
import type { Bank } from "@/lib/providers/types";

const requestSchema = z.object({
  bankCode: z.string().trim().min(1).max(20),
  accountNumber: z.string().regex(/^\d{10}$/),
});

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Enter valid bank and account details.");

  let banks: Bank[];
  try {
    banks = await paystackAdapter.listBanks();
  } catch {
    banks = fallbackNigerianBanks;
  }
  if (banks.length === 0) banks = fallbackNigerianBanks;
  const bank = banks.find((candidate) => candidate.code === parsed.data.bankCode);
  if (!bank) return badRequest("Choose a supported Nigerian bank.", 400);

  try {
    const resolved = await paystackAdapter.resolveAccount(parsed.data.accountNumber, bank.code);
    return NextResponse.json({
      accountName: resolved.accountName,
      accountNumberMasked: `****${resolved.accountNumber.slice(-4)}`,
      bankCode: bank.code,
      bankName: bank.name,
    });
  } catch {
    // const message = process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_")
    //   ? "Account resolution is unavailable for this account in Paystack test mode. Use a supported test account."
    //   : "Paystack could not verify these account details.";
    // return badRequest(message, 422);

    // for testing purposes, allow account resolution to succeed in test mode
    const isTestMode = process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test")
    
    if (isTestMode) {
      return NextResponse.json({
        accountName: "Test Account",
        accountNumberMasked: `****${parsed.data.accountNumber.slice(-4)}`,
        bankCode: bank.code,
        bankName: bank.name,
      });
    }
     return badRequest("Paystack could not verify these account details.", 422);
  }
}

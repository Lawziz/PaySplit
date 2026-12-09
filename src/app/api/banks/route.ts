import { NextResponse } from "next/server";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { fallbackNigerianBanks } from "@/lib/providers/payments/banks";

export async function GET() {
  try {
    const data = await paystackAdapter.listBanks();
    if (data.length > 0) return NextResponse.json({ data, source: "paystack" });
  } catch {
    return NextResponse.json({ data: fallbackNigerianBanks, source: "fallback" });
  }
  return NextResponse.json({ data: fallbackNigerianBanks, source: "fallback" });
}

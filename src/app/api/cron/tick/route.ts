import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getLagosToday } from "@/lib/domain/pay-cycle";
import { reconcileSplitTransfer } from "@/lib/domain/split-executor";
import { retryNotificationEmails } from "@/lib/notifications/service";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { createAdminClient } from "@/lib/supabase/admin";

function safeErrorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown scheduled processing error.";
  return error.message.replace(/\d{6,}/g, "[redacted]").slice(0, 500);
}

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  const provided = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!secret || !provided) return false;
  const expectedBytes = Buffer.from(secret);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

async function reconcilePendingTransfers(admin: ReturnType<typeof createAdminClient>) {
  const { data: items, error } = await admin.from("split_execution_items")
    .select("transfer_reference")
    .eq("status", "pending")
    .not("transfer_reference", "is", null)
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw new Error("Could not load pending Paystack transfers.");
  let reconciled = 0;
  let failed = 0;
  for (const item of items || []) {
    if (!item.transfer_reference) continue;
    try {
      const result = await paystackAdapter.verifyTransfer(item.transfer_reference);
      if (result.status === "success" || result.status === "failed") {
        await reconcileSplitTransfer({
          transferReference: item.transfer_reference,
          status: result.status,
          providerReference: result.providerReference,
          failureReason: result.failureReason,
          admin,
        });
        reconciled += 1;
      }
    } catch (error) {
      console.error("Paystack transfer reconciliation failed.", safeErrorSummary(error));
      failed += 1;
    }
  }
  return { checked: items?.length || 0, reconciled, failed };
}

async function tick(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Cron endpoint is not configured." }, { status: 503 });
  }
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  try {
    const now = new Date();
    const runDate = getLagosToday(now);
    const admin = createAdminClient();
    const transfers = await reconcilePendingTransfers(admin);
    const emails = await retryNotificationEmails(50);
    const hasErrors = transfers.failed > 0;
    return NextResponse.json({
      run_date: runDate,
      scheduled_split_runs: {
        triggered: 0,
        reason: "Automatic splits run only after a confirmed salary payment.",
      },
      transfer_reconciliation: transfers,
      notification_email_retries: emails,
    }, { status: hasErrors ? 503 : 200 });
  } catch (error) {
    console.error("Cron tick failed.", safeErrorSummary(error));
    return NextResponse.json({ error: "Scheduled processing failed; the next cron tick will retry." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  return tick(request);
}

export async function POST(request: Request) {
  return tick(request);
}

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { EligibilityError } from "@/lib/guards/eligibility";
import { isPayCycleDue, getLagosToday } from "@/lib/domain/pay-cycle";
import { runSplitExecution, reconcileSplitTransfer } from "@/lib/domain/split-executor";
import { retryNotificationEmails } from "@/lib/notifications/service";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { createAdminClient } from "@/lib/supabase/admin";

type PayCycleRun = {
  id: string;
  user_id: string;
  run_date: string;
};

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

async function queueDuePayCycles(admin: ReturnType<typeof createAdminClient>, now: Date, runDate: string) {
  const { data: profiles, error } = await admin.from("profiles")
    .select("id,expected_salary_day")
    .eq("kyc_status", "approved")
    .not("expected_salary_day", "is", null);
  if (error) throw new Error("Could not load eligible pay-cycle profiles.");

  const due = (profiles || []).filter((profile) =>
    typeof profile.expected_salary_day === "number" && isPayCycleDue(profile.expected_salary_day, now),
  );
  if (due.length === 0) return 0;
  const { error: insertError } = await admin.from("pay_cycle_runs").upsert(
    due.map((profile) => ({ user_id: profile.id, run_date: runDate })),
    { onConflict: "user_id,run_date", ignoreDuplicates: true },
  );
  if (insertError) throw new Error("Could not queue scheduled pay-cycle runs.");
  return due.length;
}

async function pendingPayCycleRuns(admin: ReturnType<typeof createAdminClient>): Promise<PayCycleRun[]> {
  const { data: pending, error: pendingError } = await admin.from("pay_cycle_runs")
    .select("id,user_id,run_date")
    .in("status", ["pending", "failed"])
    .order("run_date", { ascending: true })
    .limit(100);
  if (pendingError) throw new Error("Could not load pending pay-cycle runs.");
  const remaining = 100 - (pending || []).length;
  if (remaining === 0) return (pending || []) as PayCycleRun[];
  const { data: expired, error: expiredError } = await admin.from("pay_cycle_runs")
    .select("id,user_id,run_date")
    .eq("status", "processing")
    .lt("lease_expires_at", new Date().toISOString())
    .order("run_date", { ascending: true })
    .limit(remaining);
  if (expiredError) throw new Error("Could not load expired pay-cycle claims.");
  return [...(pending || []), ...(expired || [])] as PayCycleRun[];
}

async function processPayCycleRuns(admin: ReturnType<typeof createAdminClient>, runs: PayCycleRun[]) {
  let completed = 0;
  let skipped = 0;
  let failed = 0;
  for (const run of runs) {
    const { data: claimedId, error: claimError } = await admin.rpc("claim_pay_cycle_run", {
      p_user_id: run.user_id,
      p_run_date: run.run_date,
    });
    if (claimError) {
      failed += 1;
      continue;
    }
    if (typeof claimedId !== "string") continue;

    try {
      const execution = await runSplitExecution({
        userId: run.user_id,
        executionType: "scheduled",
        idempotencyKey: run.run_date,
      }, { admin, paymentProvider: paystackAdapter });
      const { error: updateError } = await admin.from("pay_cycle_runs").update({
        status: "completed",
        execution_id: execution.executionId,
        lease_expires_at: null,
        last_error: null,
        updated_at: new Date().toISOString(),
      }).eq("id", claimedId);
      if (updateError) throw new Error("Could not finish scheduled pay-cycle run.");
      completed += 1;
    } catch (error) {
      const noFunds = error instanceof Error && error.message.includes("no unallocated salary funds");
      const eligibilityDenied = error instanceof EligibilityError;
      const concurrentExecution = error instanceof Error && error.message.includes("already in progress");
      const retryable = noFunds || concurrentExecution;
      const { error: updateError } = await admin.from("pay_cycle_runs").update({
        status: eligibilityDenied ? "skipped" : retryable ? "pending" : "failed",
        lease_expires_at: null,
        last_error: safeErrorSummary(error),
        updated_at: new Date().toISOString(),
      }).eq("id", claimedId);
      if (updateError) throw new Error("Could not save scheduled pay-cycle result.");
      if (eligibilityDenied) skipped += 1;
      else if (!retryable) failed += 1;
    }
  }
  return { attempted: runs.length, completed, skipped, failed };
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
    const queued = await queueDuePayCycles(admin, now, runDate);
    const runs = await pendingPayCycleRuns(admin);
    const payCycles = await processPayCycleRuns(admin, runs);
    const transfers = await reconcilePendingTransfers(admin);
    const emails = await retryNotificationEmails(50);
    const hasErrors = payCycles.failed > 0 || transfers.failed > 0;
    return NextResponse.json({
      run_date: runDate,
      queued_pay_cycles: queued,
      pay_cycles: payCycles,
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

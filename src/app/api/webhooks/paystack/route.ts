import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { createAdminClient } from "@/lib/supabase/admin";
import { postLedgerTransaction } from "@/lib/domain/ledger";
import { runSplitExecution, reconcileSplitTransfer } from "@/lib/domain/split-executor";
import { publishUserNotification } from "@/lib/notifications/service";
import { formatNaira } from "@/lib/money";

type PaystackEvent = {
  event: string;
  data: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function eventFromBody(value: unknown): PaystackEvent | null {
  if (!isRecord(value) || typeof value.event !== "string" || !isRecord(value.data)) return null;
  return { event: value.event, data: value.data };
}

function referenceValue(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  return null;
}

function signatureIsValid(rawBody: string, signature: string, secret: string): boolean {
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const receivedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes);
}

async function updateEvent(admin: ReturnType<typeof createAdminClient>, eventId: string, status: string) {
  const { error } = await admin.from("provider_events").update({
    processing_status: status,
    processing_started_at: null,
    processed_at: new Date().toISOString(),
  }).eq("provider", "paystack").eq("provider_event_id", eventId);
  if (error) throw new Error("Could not update Paystack event status.");
}

async function processSalaryPayment(
  admin: ReturnType<typeof createAdminClient>,
  event: PaystackEvent,
): Promise<boolean> {
  const reference = referenceValue(event.data.reference);
  if (!reference) throw new Error("Paystack salary event has no transaction reference.");

  const verified = await paystackAdapter.verifyPayIn(reference);
  if (verified.status !== "success") return false;
  if (verified.currency !== "NGN" || !Number.isSafeInteger(verified.amountKobo) || verified.amountKobo <= 0) {
    throw new Error("Paystack salary payment has an invalid verified amount.");
  }

  let accountQuery = admin.from("salary_accounts")
    .select("id,user_id,account_number,provider_reference,provider_customer_reference,status")
    .eq("provider", "paystack");
  if (verified.receiverAccountNumber) {
    accountQuery = accountQuery.eq("account_number", verified.receiverAccountNumber);
  } else if (verified.providerAccountId) {
    accountQuery = accountQuery.eq("provider_reference", verified.providerAccountId);
  } else if (verified.customerReference && /dedicated|nuban/i.test(verified.channel || "")) {
    accountQuery = accountQuery.eq("provider_customer_reference", verified.customerReference);
  } else {
    return false;
  }
  const { data: salaryAccount, error: accountError } = await accountQuery.maybeSingle();
  if (accountError) throw new Error("Could not match confirmed Paystack payment to salary account.");
  if (!salaryAccount || salaryAccount.status !== "active") return false;

  const safeEvent = {
    event: event.event,
    reference,
    amount: verified.amountKobo,
    currency: verified.currency,
    channel: verified.channel,
  };
  const { error: insertError } = await admin.from("salary_payments").insert({
    user_id: salaryAccount.user_id,
    salary_account_id: salaryAccount.id,
    provider: "paystack",
    provider_reference: verified.reference,
    amount_kobo: verified.amountKobo,
    currency: verified.currency,
    status: "successful",
    confirmed_at: new Date().toISOString(),
    raw_event: safeEvent,
  }).select("id").maybeSingle();

  if (insertError && insertError.code !== "23505") throw new Error("Could not record confirmed salary payment.");
  const { data: salaryPayment, error: paymentError } = await admin.from("salary_payments")
    .select("id,user_id,amount_kobo,status")
    .eq("provider", "paystack")
    .eq("provider_reference", verified.reference)
    .maybeSingle();
  if (paymentError || !salaryPayment || salaryPayment.user_id !== salaryAccount.user_id
    || String(salaryPayment.amount_kobo) !== String(verified.amountKobo)
    || salaryPayment.status !== "successful") {
    throw new Error("Recorded salary payment does not match the confirmed provider transaction.");
  }

  await postLedgerTransaction({
    userId: salaryAccount.user_id,
    reference: `salary:${salaryPayment.id}`,
    type: "salary_in",
    amountKobo: verified.amountKobo,
    status: "successful",
    description: "Confirmed salary account deposit",
    provider: "paystack",
    providerReference: verified.reference,
    sourceReference: verified.reference,
    entries: [
      { accountCode: "funding:external", accountType: "asset", direction: "debit", amountKobo: verified.amountKobo },
      { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo: verified.amountKobo },
    ],
  }, admin);

  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("kyc_status")
    .eq("id", salaryAccount.user_id)
    .maybeSingle();
  if (profileError) throw new Error("Could not confirm split eligibility after salary payment.");
  if (profile?.kyc_status === "approved") {
    await runSplitExecution({
      userId: salaryAccount.user_id,
      executionType: "automatic",
      salaryPaymentId: salaryPayment.id,
    }, { admin, paymentProvider: paystackAdapter });
  }
  await publishUserNotification({
    userId: salaryAccount.user_id,
    eventKey: `salary-pay-in:${salaryPayment.id}:confirmed`,
    title: "Salary payment confirmed",
    body: `${formatNaira(verified.amountKobo)} has been confirmed in your salary account.`,
    subject: "Your PaySplit salary payment is confirmed",
    metadata: {
      salary_payment_id: salaryPayment.id,
      provider_reference: verified.reference,
      amount_kobo: verified.amountKobo,
      currency: verified.currency,
    },
  });
  return true;
}

async function processTransfer(
  admin: ReturnType<typeof createAdminClient>,
  event: PaystackEvent,
): Promise<void> {
  const reference = referenceValue(event.data.reference);
  if (!reference) throw new Error("Paystack transfer event has no reference.");
  const { data: item, error: itemError } = await admin.from("split_execution_items")
    .select("id")
    .eq("transfer_reference", reference)
    .maybeSingle();
  if (itemError) throw new Error("Could not match Paystack transfer event.");
  if (!item) return;

  const verified = await paystackAdapter.verifyTransfer(reference);
  if (event.event !== "transfer.reversed" && (verified.status === "pending" || verified.status === "retrying")) return;
  const status = event.event === "transfer.reversed" ? "reversed" : verified.status;
  if (status === "pending") return;
  await reconcileSplitTransfer({
    transferReference: reference,
    status,
    providerReference: verified.providerReference,
    failureReason: typeof event.data.message === "string" ? event.data.message : verified.failureReason,
    admin,
  });
}

export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY || process.env.PAYSTACK_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });

  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature");
  if (!signature || !signatureIsValid(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid webhook JSON." }, { status: 400 });
  }
  const event = eventFromBody(parsed);
  if (!event) return NextResponse.json({ error: "Invalid webhook event." }, { status: 400 });

  const reference = referenceValue(event.data.reference);
  const eventIdentifier = referenceValue(event.data.id) || reference;
  const providerEventId = eventIdentifier ? `${event.event}:${eventIdentifier}` : null;
  if (!providerEventId) return NextResponse.json({ error: "Webhook event has no stable identifier." }, { status: 400 });

  const admin = createAdminClient();
  const safePayload = {
    event: event.event,
    id: referenceValue(event.data.id),
    reference,
    status: typeof event.data.status === "string" ? event.data.status : null,
    amount: typeof event.data.amount === "number" && Number.isSafeInteger(event.data.amount) ? event.data.amount : null,
    currency: typeof event.data.currency === "string" ? event.data.currency : null,
    channel: typeof event.data.channel === "string" ? event.data.channel : null,
    transfer_code: referenceValue(event.data.transfer_code),
  };
  const { error: insertError } = await admin.from("provider_events").insert({
    provider: "paystack",
    provider_event_id: providerEventId,
    event_type: event.event,
    signature_verified: true,
    processing_status: "received",
    payload: safePayload,
  });
  if (insertError?.code === "23505") {
    const { data: prior, error: priorError } = await admin.from("provider_events")
      .select("processing_status")
      .eq("provider", "paystack")
      .eq("provider_event_id", providerEventId)
      .maybeSingle();
    if (priorError || !prior) return NextResponse.json({ error: "Could not check webhook event status." }, { status: 500 });
    if (prior.processing_status === "processed" || prior.processing_status === "ignored") {
      return NextResponse.json({ received: true, duplicate: true });
    }
  } else if (insertError) {
    return NextResponse.json({ error: "Could not record webhook event." }, { status: 500 });
  }

  const claimTime = new Date();
  const { data: claim, error: claimError } = await admin.from("provider_events").update({
    processing_status: "processing",
    processing_started_at: claimTime.toISOString(),
    processed_at: null,
  }).eq("provider", "paystack").eq("provider_event_id", providerEventId)
    .in("processing_status", ["received", "failed"])
    .select("id")
    .maybeSingle();
  if (claimError) return NextResponse.json({ error: "Could not claim webhook event processing." }, { status: 500 });
  let eventClaimed = Boolean(claim);
  if (!eventClaimed) {
    const staleBefore = new Date(claimTime.getTime() - 5 * 60_000).toISOString();
    const { data: staleClaim, error: staleClaimError } = await admin.from("provider_events").update({
      processing_started_at: claimTime.toISOString(),
      processed_at: null,
    }).eq("provider", "paystack").eq("provider_event_id", providerEventId)
      .eq("processing_status", "processing")
      .lt("processing_started_at", staleBefore)
      .select("id")
      .maybeSingle();
    if (staleClaimError) return NextResponse.json({ error: "Could not claim webhook event processing." }, { status: 500 });
    eventClaimed = Boolean(staleClaim);
  }
  if (!eventClaimed) return NextResponse.json({ received: true, duplicate: true });

  try {
    if (event.event === "charge.success") {
      const salaryPaymentProcessed = await processSalaryPayment(admin, event);
      await updateEvent(admin, providerEventId, salaryPaymentProcessed ? "processed" : "ignored");
    } else if (event.event === "transfer.success" || event.event === "transfer.failed" || event.event === "transfer.reversed") {
      await processTransfer(admin, event);
      await updateEvent(admin, providerEventId, "processed");
    } else {
      await updateEvent(admin, providerEventId, "ignored");
    }
    return NextResponse.json({ received: true });
  } catch {
    try {
      await updateEvent(admin, providerEventId, "failed");
    } catch {
      return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
    }
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}

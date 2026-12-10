import { randomUUID } from "node:crypto";
import { z } from "zod";
import { NextResponse } from "next/server";
import { apiUser } from "@/app/api/_utils";
import { AdminForbiddenError, requireApiAdmin } from "@/lib/auth";
import { runSplitExecution } from "@/lib/domain/split-executor";
import { postLedgerTransaction } from "@/lib/domain/ledger";
import { formatNaira } from "@/lib/money";
import { publishUserNotification } from "@/lib/notifications/service";

const schema = z.object({
  targetUserId: z.string().uuid(),
  amountKobo: z.number().int().positive().safe(),
  reference: z.string().trim().min(1).max(120).optional(),
  triggerAutoSplit: z.boolean().optional().default(true),
});

type SalaryPayment = {
  id: string;
  user_id: string;
  provider_reference: string;
  amount_kobo: number | string;
  status: string;
};

async function saveAudit(
  admin: Awaited<ReturnType<typeof requireApiAdmin>>["admin"],
  adminUserId: string,
  targetUserId: string,
  reference: string,
  amountKobo: number,
  triggerAutoSplit: boolean,
  splitError: string | null,
) {
  const { error } = await admin.from("admin_audit_logs").insert({
    admin_user_id: adminUserId,
    actor_type: "admin",
    action: "admin_test_salary_payin",
    target_type: "user",
    target_id: targetUserId,
    metadata: {
      amount_kobo: amountKobo,
      reference,
      trigger_auto_split: triggerAutoSplit,
      split_error: splitError,
    },
    event_reference: `admin-pay-in:${reference}`,
  });
  if (error && error.code !== "23505") throw new Error("Could not record the admin pay-in audit event.");
}

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;

  let context: Awaited<ReturnType<typeof requireApiAdmin>>;
  try {
    context = await requireApiAdmin(auth);
  } catch (error) {
    if (error instanceof AdminForbiddenError) {
      return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
    }
    return NextResponse.json({ error: "Could not verify administrator access." }, { status: 500 });
  }

  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Enter a valid user, positive integer-kobo amount, and optional reference." }, { status: 400 });
  if (process.env.ADMIN_PAYIN_SIMULATOR_ENABLED !== "true"
    || process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_live_")) {
    return NextResponse.json({ error: "The test pay-in simulator is disabled or the Paystack account is in live mode." }, { status: 503 });
  }

  const reference = input.data.reference || `admin_test_${randomUUID().replaceAll("-", "")}`;
  const { error: requestAuditError } = await context.admin.from("admin_audit_logs").insert({
    admin_user_id: auth.user.id,
    actor_type: "admin",
    action: "admin_test_salary_payin_requested",
    target_type: "user",
    target_id: input.data.targetUserId,
    metadata: {
      amount_kobo: input.data.amountKobo,
      reference,
      trigger_auto_split: input.data.triggerAutoSplit,
    },
    event_reference: `admin-pay-in-request:${reference}`,
  });
  if (requestAuditError && requestAuditError.code !== "23505") {
    return NextResponse.json({ error: "Could not record the admin pay-in request." }, { status: 500 });
  }

  const { data: profile, error: profileError } = await context.admin.from("profiles")
    .select("id,kyc_status")
    .eq("id", input.data.targetUserId)
    .maybeSingle();
  if (profileError) return NextResponse.json({ error: "Could not validate the target user's profile." }, { status: 500 });
  if (!profile || profile.kyc_status !== "approved") {
    return NextResponse.json({ error: "The target user must have approved KYC before a test salary pay-in." }, { status: 400 });
  }

  const { data: salaryAccount, error: salaryAccountError } = await context.admin.from("salary_accounts")
    .select("id,account_number,status")
    .eq("user_id", profile.id)
    .maybeSingle();
  if (salaryAccountError) return NextResponse.json({ error: "Could not validate the target user's salary account." }, { status: 500 });
  if (!salaryAccount || salaryAccount.status !== "active" || !salaryAccount.account_number) {
    return NextResponse.json({ error: "The target user must have an active, provisioned salary account." }, { status: 400 });
  }

  let salaryPayment: SalaryPayment | null = null;
  const { data: existingPayment, error: existingError } = await context.admin.from("salary_payments")
    .select("id,user_id,provider_reference,amount_kobo,status")
    .eq("provider", "admin_test")
    .eq("provider_reference", reference)
    .maybeSingle();
  if (existingError) return NextResponse.json({ error: "Could not check the test pay-in reference." }, { status: 500 });
  let duplicate = Boolean(existingPayment);
  if (existingPayment) {
    if (existingPayment.user_id !== profile.id
      || String(existingPayment.amount_kobo) !== String(input.data.amountKobo)
      || existingPayment.status !== "successful") {
      return NextResponse.json({ error: "This reference was already used with different pay-in details." }, { status: 409 });
    }
    salaryPayment = existingPayment as SalaryPayment;
  } else {
    const { data: createdPayment, error: insertError } = await context.admin.from("salary_payments").insert({
      user_id: profile.id,
      salary_account_id: salaryAccount.id,
      provider: "admin_test",
      provider_reference: reference,
      amount_kobo: input.data.amountKobo,
      currency: "NGN",
      status: "successful",
      confirmed_at: new Date().toISOString(),
      raw_event: { event: "admin.test_payin", reference, amount_kobo: input.data.amountKobo },
    }).select("id,user_id,provider_reference,amount_kobo,status").maybeSingle();
    if (insertError?.code === "23505") {
      const { data: concurrentPayment, error: concurrentError } = await context.admin.from("salary_payments")
        .select("id,user_id,provider_reference,amount_kobo,status")
        .eq("provider", "admin_test")
        .eq("provider_reference", reference)
        .maybeSingle();
      if (concurrentError || !concurrentPayment) return NextResponse.json({ error: "Could not resolve the concurrent test pay-in." }, { status: 500 });
      if (concurrentPayment.user_id !== profile.id || String(concurrentPayment.amount_kobo) !== String(input.data.amountKobo)) {
        return NextResponse.json({ error: "This reference was already used with different pay-in details." }, { status: 409 });
      }
      salaryPayment = concurrentPayment as SalaryPayment;
      duplicate = true;
    } else if (insertError || !createdPayment) {
      return NextResponse.json({ error: "Could not create the confirmed test salary payment." }, { status: 500 });
    } else {
      salaryPayment = createdPayment as SalaryPayment;
    }
  }

  await postLedgerTransaction({
    userId: profile.id,
    reference: `salary:${salaryPayment.id}`,
    type: "salary_in",
    amountKobo: input.data.amountKobo,
    status: "successful",
    description: "Admin sandbox test salary pay-in",
    provider: "admin_test",
    providerReference: reference,
    sourceReference: reference,
    metadata: { simulator: "admin_test" },
    entries: [
      { accountCode: "funding:external", accountType: "asset", direction: "debit", amountKobo: input.data.amountKobo },
      { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo: input.data.amountKobo },
    ],
  }, context.admin);

  await publishUserNotification({
    userId: profile.id,
    eventKey: `salary-pay-in:${salaryPayment.id}:confirmed`,
    title: "Test salary payment confirmed",
    body: `${formatNaira(input.data.amountKobo)} was recorded by an administrator as a sandbox salary payment.`,
    subject: "Your PaySplit test salary payment is confirmed",
    metadata: {
      salary_payment_id: salaryPayment.id,
      provider_reference: reference,
      amount_kobo: input.data.amountKobo,
      currency: "NGN",
      simulator: "admin_test",
    },
  });

  let splitExecution: Record<string, unknown> | null = null;
  let splitError: string | null = null;
  if (input.data.triggerAutoSplit) {
    try {
      const result = await runSplitExecution({
        userId: profile.id,
        executionType: "admin_test",
        salaryPaymentId: salaryPayment.id,
      }, { admin: context.admin });
      const { data: items, error: itemsError } = await context.admin.from("split_execution_items")
        .select("id,destination_type,destination_id,requested_kobo,available_kobo,allocated_kobo,status,reason")
        .eq("execution_id", result.executionId)
        .order("priority", { ascending: true })
        .order("created_at", { ascending: true });
      if (itemsError) throw new Error("Could not load the split execution breakdown.");
      splitExecution = { ...result, items: (items || []).map((item) => ({
        ...item,
        requested_kobo: Number(item.requested_kobo),
        available_kobo: Number(item.available_kobo),
        allocated_kobo: Number(item.allocated_kobo),
      })) };
    } catch (error) {
      splitError = error instanceof Error ? error.message.replace(/\d{6,}/g, "[redacted]").slice(0, 300) : "Split execution failed.";
    }
  }

  try {
    await saveAudit(context.admin, auth.user.id, profile.id, reference, input.data.amountKobo, input.data.triggerAutoSplit, splitError);
  } catch {
    return NextResponse.json({
      error: "The test pay-in was recorded, but its admin audit event could not be saved. Retry with the same reference.",
      payment: { id: salaryPayment.id, reference, amountKobo: input.data.amountKobo },
      splitExecution,
    }, { status: 500 });
  }

  const resultBody = {
    payment: { id: salaryPayment.id, reference, amountKobo: input.data.amountKobo, duplicate },
    splitExecution,
  };
  if (splitError) {
    return NextResponse.json({
      ...resultBody,
      error: `Pay-in was recorded, but automatic split execution failed: ${splitError}`,
      splitError,
    }, { status: 500 });
  }
  return NextResponse.json(resultBody, { status: duplicate ? 200 : 201 });
}

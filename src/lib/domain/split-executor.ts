import { randomUUID } from "node:crypto";
import { decryptKycIdentifier } from "@/lib/kyc/crypto";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import type { PaymentProvider, TransferStatus } from "@/lib/providers/types";
import { requireApprovedKyc } from "@/lib/guards/eligibility";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getLedgerAccountBalance,
  postLedgerTransaction,
} from "@/lib/domain/ledger";
import { calculateSplit, type AllocationRule, type SplitPreview } from "@/lib/domain/split-engine";
import { assertExecutionTriggerAllowed, type SplitExecutionType } from "@/lib/domain/split-trigger";
import { formatNaira } from "@/lib/money";
import { publishUserNotification } from "@/lib/notifications/service";

type AdminClient = ReturnType<typeof createAdminClient>;
type ExecutionType = SplitExecutionType;
type ExecutionStatus = "success" | "partially_completed" | "pending" | "failed";

type RuleRow = {
  id: string;
  name: string;
  destination_type: "wallet" | "beneficiary";
  destination_id: string;
  allocation_method: "fixed" | "percentage";
  allocation_value: number | string;
  priority: number;
  created_at: string;
};

type ExecutionRow = {
  id: string;
  user_id: string;
  execution_type: ExecutionType;
  status: ExecutionStatus;
  original_salary_kobo: number | string;
  initial_available_kobo: number | string;
  total_allocated_kobo: number | string;
  remaining_kobo: number | string;
};

type ExecutionItem = {
  id: string;
  execution_id: string;
  rule_id: string;
  destination_type: "wallet" | "beneficiary";
  destination_id: string;
  priority: number;
  requested_kobo: number | string;
  available_kobo: number | string;
  allocated_kobo: number | string;
  status: "allocated" | "success" | "skipped" | "pending" | "failed";
  reason: string | null;
  transfer_reference: string | null;
  provider_reference: string | null;
  transaction_id: string | null;
  ledger_reference: string | null;
};

function normalizeExecutionStatus(status: string): ExecutionStatus {
  if (status === "successful") return "success";
  if (status === "success" || status === "partially_completed" || status === "pending" || status === "failed") return status;
  throw new Error("Split execution has an unsupported status.");
}

export interface RunSplitInput {
  userId: string;
  executionType: ExecutionType;
  salaryPaymentId?: string;
  idempotencyKey?: string;
}

export interface SplitExecutionResult {
  executionId: string;
  status: ExecutionStatus;
  originalSalaryKobo: number;
  totalAllocatedKobo: number;
  remainingKobo: number;
}

function minorUnits(value: unknown, label: string, allowZero = true): number {
  let parsed: bigint;
  if (typeof value === "bigint") parsed = value;
  else if (typeof value === "number" && Number.isSafeInteger(value)) parsed = BigInt(value);
  else if (typeof value === "string" && /^-?\d+$/.test(value)) parsed = BigInt(value);
  else throw new Error(`${label} must be an integer number of kobo.`);
  if (parsed < BigInt(0) || (!allowZero && parsed === BigInt(0)) || parsed > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`${label} is outside the supported integer-kobo range.`);
  }
  return Number(parsed);
}

function mapRule(row: RuleRow): AllocationRule {
  return {
    id: row.id,
    name: row.name,
    destinationId: row.destination_id,
    destinationType: row.destination_type,
    method: row.allocation_method,
    value: String(row.allocation_value),
    priority: Number(row.priority),
    createdAt: row.created_at,
    active: true,
  };
}

async function loadActiveRules(admin: AdminClient, userId: string): Promise<RuleRow[]> {
  const { data, error } = await admin.from("split_rules")
    .select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,created_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not load active split rules.");
  return (data || []) as RuleRow[];
}

async function findExecution(admin: AdminClient, reference: string): Promise<ExecutionRow | null> {
  const { data, error } = await admin.from("split_executions")
    .select("id,user_id,execution_type,status,original_salary_kobo,initial_available_kobo,total_allocated_kobo,remaining_kobo")
    .eq("execution_reference", reference)
    .maybeSingle();
  if (error) throw new Error("Could not load split execution state.");
  return data as ExecutionRow | null;
}

async function readExecutionItems(admin: AdminClient, executionId: string): Promise<ExecutionItem[]> {
  const { data, error } = await admin.from("split_execution_items")
    .select("id,execution_id,rule_id,destination_type,destination_id,priority,requested_kobo,available_kobo,allocated_kobo,status,reason,transfer_reference,provider_reference,transaction_id,ledger_reference")
    .eq("execution_id", executionId)
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not load split execution items.");
  return (data || []) as ExecutionItem[];
}

async function insertExecutionItems(
  admin: AdminClient,
  executionId: string,
  rules: RuleRow[],
  preview: SplitPreview,
): Promise<ExecutionItem[]> {
  const byRule = new Map(rules.map((rule) => [rule.id, rule]));
  const rows = preview.allocations.map((allocation) => {
    const rule = byRule.get(allocation.ruleId);
    if (!rule) throw new Error("A split rule disappeared while creating an execution.");
    const id = randomUUID();
    const isSkipped = allocation.status === "skipped";
    return {
      id,
      execution_id: executionId,
      rule_id: allocation.ruleId,
      destination_type: rule.destination_type,
      destination_id: rule.destination_id,
      priority: rule.priority,
      requested_kobo: allocation.requestedKobo,
      available_kobo: allocation.availableKobo,
      allocated_kobo: 0,
      status: isSkipped ? "skipped" : "pending",
      reason: isSkipped
        ? `Skipped — Insufficient Funds (requested ${allocation.requestedKobo}; available ${allocation.availableKobo} kobo)`
        : null,
      transfer_reference: !isSkipped && rule.destination_type === "beneficiary"
        ? `ps_${id.replaceAll("-", "")}`
        : null,
    };
  });
  if (rows.length === 0) return [];
  const { error } = await admin.from("split_execution_items").insert(rows);
  if (error && error.code !== "23505") throw new Error("Could not create split execution items.");
  return readExecutionItems(admin, executionId);
}

async function loadBeneficiary(admin: AdminClient, userId: string, beneficiaryId: string) {
  const { data, error } = await admin.from("beneficiaries")
    .select("id,name,account_name,bank_code,account_number_encrypted,paystack_recipient_code")
    .eq("id", beneficiaryId)
    .eq("user_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw new Error("Could not load beneficiary details.");
  return data;
}

async function ensureRecipient(
  admin: AdminClient,
  userId: string,
  beneficiaryId: string,
  provider: PaymentProvider,
): Promise<string> {
  const beneficiary = await loadBeneficiary(admin, userId, beneficiaryId);
  if (!beneficiary) throw new Error("Beneficiary is unavailable.");
  if (beneficiary.paystack_recipient_code) return beneficiary.paystack_recipient_code;
  if (!beneficiary.account_number_encrypted) throw new Error("Beneficiary account details must be saved again before transfer.");
  const accountNumber = decryptKycIdentifier(beneficiary.account_number_encrypted);
  const recipient = await provider.createTransferRecipient({
    name: beneficiary.account_name || beneficiary.name,
    accountNumber,
    bankCode: beneficiary.bank_code,
    currency: "NGN",
  });
  const { error } = await admin.from("beneficiaries")
    .update({ paystack_recipient_code: recipient.recipientCode, updated_at: new Date().toISOString() })
    .eq("id", beneficiaryId)
    .eq("user_id", userId);
  if (error) throw new Error("Could not save beneficiary provider details.");
  return recipient.recipientCode;
}

async function postWalletAllocation(
  admin: AdminClient,
  userId: string,
  executionId: string,
  item: ExecutionItem,
): Promise<void> {
  const amountKobo = minorUnits(item.requested_kobo, "Wallet allocation", false);
  const { data: wallet, error: walletError } = await admin.from("wallets")
    .select("id")
    .eq("id", item.destination_id)
    .eq("user_id", userId)
    .is("archived_at", null)
    .maybeSingle();
  if (walletError || !wallet) {
    const { error } = await admin.from("split_execution_items")
      .update({ status: "failed", allocated_kobo: 0, reason: "Wallet destination is unavailable." })
      .eq("id", item.id);
    if (error) throw new Error("Could not mark wallet destination unavailable.");
    return;
  }

  const reference = `split-item:${item.id}:wallet`;
  const transaction = await postLedgerTransaction({
    userId,
    reference,
    type: "wallet_allocation",
    amountKobo,
    status: "successful",
    description: "Salary allocation to wallet",
    splitExecutionId: executionId,
    entries: [
      { accountCode: "salary_account", accountType: "liability", direction: "debit", amountKobo },
      { accountCode: `wallet:${item.destination_id}`, accountType: "liability", direction: "credit", amountKobo },
    ],
  }, admin);
  const { error } = await admin.from("split_execution_items").update({
    status: "success",
    allocated_kobo: amountKobo,
    transaction_id: transaction.transactionId,
    ledger_reference: reference,
    reason: null,
  }).eq("id", item.id);
  if (error) throw new Error("Could not update wallet allocation status.");
}

async function reserveBeneficiaryTransfer(
  admin: AdminClient,
  userId: string,
  executionId: string,
  item: ExecutionItem,
): Promise<{ reference: string; transactionId: string }> {
  const amountKobo = minorUnits(item.requested_kobo, "Beneficiary transfer", false);
  const reference = `split-item:${item.id}:outbound`;
  const ledger = await postLedgerTransaction({
    userId,
    reference,
    type: "beneficiary_transfer",
    amountKobo,
    status: "pending",
    description: "Beneficiary split transfer reserved",
    splitExecutionId: executionId,
    sourceReference: item.transfer_reference,
    entries: [
      { accountCode: "salary_account", accountType: "liability", direction: "debit", amountKobo },
      { accountCode: "clearing:outbound", accountType: "liability", direction: "credit", amountKobo },
    ],
  }, admin);
  const { error } = await admin.from("split_execution_items").update({
    transfer_reference: item.transfer_reference,
    transaction_id: ledger.transactionId,
    ledger_reference: reference,
    allocated_kobo: amountKobo,
  }).eq("id", item.id);
  if (error) throw new Error("Could not save pending transfer details.");
  return { reference, transactionId: ledger.transactionId };
}

async function postTransferSettlement(
  admin: AdminClient,
  userId: string,
  executionId: string,
  item: ExecutionItem,
): Promise<void> {
  const amountKobo = minorUnits(item.requested_kobo, "Transfer settlement", false);
  await postLedgerTransaction({
    userId,
    reference: `split-item:${item.id}:settlement`,
    type: "beneficiary_transfer",
    amountKobo,
    status: "successful",
    description: "Beneficiary transfer settled",
    splitExecutionId: executionId,
    sourceReference: item.transfer_reference,
    entries: [
      { accountCode: "clearing:outbound", accountType: "liability", direction: "debit", amountKobo },
      { accountCode: "funding:external", accountType: "asset", direction: "credit", amountKobo },
    ],
  }, admin);
}

async function postTransferReversal(
  admin: AdminClient,
  userId: string,
  executionId: string,
  item: ExecutionItem,
  settled: boolean,
): Promise<void> {
  const amountKobo = minorUnits(item.requested_kobo, "Transfer reversal", false);
  await postLedgerTransaction({
    userId,
    reference: `split-item:${item.id}:reversal`,
    type: "reversal",
    amountKobo,
    status: "reversed",
    description: "Failed or reversed beneficiary transfer returned to salary account",
    splitExecutionId: executionId,
    sourceReference: item.transfer_reference,
    entries: settled
      ? [
        { accountCode: "funding:external", accountType: "asset", direction: "debit", amountKobo },
        { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo },
      ]
      : [
        { accountCode: "clearing:outbound", accountType: "liability", direction: "debit", amountKobo },
        { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo },
      ],
  }, admin);
}

async function updateTransferState(
  admin: AdminClient,
  item: ExecutionItem,
  status: "pending" | "success" | "failed",
  providerReference?: string | null,
  failureTransactionStatus: "failed" | "reversed" = "reversed",
  failureReason?: string | null,
): Promise<void> {
  const amountKobo = status === "failed" ? 0 : minorUnits(item.requested_kobo, "Transfer allocation", false);
  const { error: itemError } = await admin.from("split_execution_items").update({
    status,
    allocated_kobo: amountKobo,
    provider_reference: providerReference ?? item.provider_reference,
    reconciled_at: status === "pending" ? null : new Date().toISOString(),
    reason: status === "failed"
      ? safeFailureReason(failureReason) || "Paystack reported a failed or reversed transfer."
      : status === "pending"
        ? "Provider confirmation is pending."
        : null,
  }).eq("id", item.id);
  if (itemError) throw new Error("Could not update transfer execution status.");
  if (item.transaction_id) {
    const transactionStatus = status === "success"
      ? "successful"
      : status === "failed"
        ? failureTransactionStatus
        : "processing";
    const { error } = await admin.from("transactions").update({
      status: transactionStatus,
      provider_reference: providerReference ?? item.provider_reference,
      updated_at: new Date().toISOString(),
    }).eq("id", item.transaction_id);
    if (error) throw new Error("Could not reconcile transfer transaction status.");
  }
}

function safeFailureReason(value: string | null | undefined): string | null {
  if (!value) return null;
  const reason = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\d{6,}/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
  return reason || null;
}

async function recalculateExecution(
  admin: AdminClient,
  executionId: string,
  userId: string,
  releaseClaim = true,
): Promise<SplitExecutionResult> {
  const items = await readExecutionItems(admin, executionId);
  const pendingCount = items.filter((item) => item.status === "pending").length;
  const successCount = items.filter((item) => item.status === "success" || item.status === "allocated").length;
  const failureCount = items.filter((item) => item.status === "failed" || item.status === "skipped").length;
  const status: ExecutionStatus = pendingCount > 0
    ? "pending"
    : failureCount > 0
      ? successCount > 0 ? "partially_completed" : "failed"
      : "success";
  const totalAllocatedBig = items.reduce((sum, item) => {
    if (item.status !== "success" && item.status !== "allocated" && item.status !== "pending") return sum;
    return sum + BigInt(minorUnits(item.allocated_kobo, "Allocated total"));
  }, BigInt(0));
  const remainingKobo = await getLedgerAccountBalance(userId, "salary_account", admin);
  if (totalAllocatedBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Split allocation exceeds the safe integer range.");
  const totalAllocatedKobo = Number(totalAllocatedBig);
  const { error } = await admin.rpc("finish_split_execution", {
    p_execution_id: executionId,
    p_status: status,
    p_total_allocated_kobo: totalAllocatedKobo,
    p_remaining_kobo: remainingKobo,
    p_release_claim: releaseClaim,
  });
  if (error) throw new Error("Could not finalize split execution.");

  const { data: execution, error: executionError } = await admin.from("split_executions")
    .select("original_salary_kobo")
    .eq("id", executionId)
    .single();
  if (executionError || !execution) throw new Error("Could not load finalized split execution.");
  const result = {
    executionId,
    status,
    originalSalaryKobo: minorUnits(execution.original_salary_kobo, "Original salary"),
    totalAllocatedKobo,
    remainingKobo,
  };
  if (status !== "pending") {
    const title = status === "success"
      ? "Split execution completed"
      : status === "partially_completed"
        ? "Split execution partially completed"
        : "Split execution failed";
    const body = status === "success"
      ? `${formatNaira(totalAllocatedKobo)} was allocated according to your active rules.`
      : status === "partially_completed"
        ? `${formatNaira(totalAllocatedKobo)} was allocated. One or more rules could not be completed.`
        : "No split allocations were completed. Review your active rules and available funds before trying again.";
    await publishUserNotification({
      userId,
      eventKey: `split-execution:${executionId}:${status}`,
      title,
      body,
      subject: title,
      metadata: {
        execution_id: executionId,
        status,
        allocated_kobo: totalAllocatedKobo,
        remaining_kobo: remainingKobo,
      },
    });
  }
  return result;
}

async function processBeneficiaryTransfer(
  admin: AdminClient,
  userId: string,
  executionId: string,
  item: ExecutionItem,
  provider: PaymentProvider,
): Promise<void> {
  const amountKobo = minorUnits(item.requested_kobo, "Beneficiary transfer", false);
  if (item.ledger_reference && item.transfer_reference) {
    try {
      const verified = await provider.verifyTransfer(item.transfer_reference);
      if (verified.status === "success" || verified.status === "failed") {
        await reconcileSplitTransfer({
          transferReference: item.transfer_reference,
          status: verified.status,
          providerReference: verified.providerReference,
          failureReason: verified.failureReason,
          admin,
        });
        return;
      }
      await updateTransferState(admin, item, "pending", verified.providerReference);
      return;
    } catch {
      // Retry with the same provider reference; the ledger reservation is already idempotent.
    }
  }

  let recipientCode: string;
  try {
    recipientCode = await ensureRecipient(admin, userId, item.destination_id, provider);
  } catch {
    if (!item.ledger_reference) {
      const { error } = await admin.from("split_execution_items")
        .update({ status: "failed", allocated_kobo: 0, reason: "Beneficiary account could not be prepared for transfer." })
        .eq("id", item.id);
      if (error) throw new Error("Could not mark beneficiary transfer unavailable.");
      return;
    }
    return;
  }

  const reservation = item.ledger_reference
    ? { reference: item.ledger_reference, transactionId: item.transaction_id || "" }
    : await reserveBeneficiaryTransfer(admin, userId, executionId, item);
  const itemWithLedger = {
    ...item,
    ledger_reference: reservation.reference,
    transaction_id: reservation.transactionId || item.transaction_id,
    allocated_kobo: amountKobo,
  };
  try {
    const transfer = await provider.initiateTransfer({
      userId,
      amountKobo,
      recipientCode,
      reference: item.transfer_reference || `ps_${item.id.replaceAll("-", "")}`,
      reason: "PaySplit salary allocation",
      currency: "NGN",
    });
    if (transfer.status === "success" || transfer.status === "failed") {
      await reconcileSplitTransfer({
        transferReference: transfer.reference,
        status: transfer.status,
        providerReference: transfer.providerReference,
        failureReason: transfer.failureReason,
        admin,
      });
    } else {
      await updateTransferState(admin, itemWithLedger, "pending", transfer.providerReference);
    }
  } catch {
    await updateTransferState(admin, itemWithLedger, "pending");
  }
}

async function processWalletItem(
  admin: AdminClient,
  userId: string,
  executionId: string,
  item: ExecutionItem,
): Promise<void> {
  if (item.status === "success" || item.status === "failed" || item.status === "skipped") return;
  await postWalletAllocation(admin, userId, executionId, item);
}

async function processExecutionItems(
  admin: AdminClient,
  userId: string,
  executionId: string,
  provider: PaymentProvider,
  items: ExecutionItem[],
): Promise<void> {
  for (const item of items) {
    if (item.status === "success" || item.status === "allocated" || item.status === "failed" || item.status === "skipped") continue;
    if (item.destination_type === "wallet") {
      await processWalletItem(admin, userId, executionId, item);
    } else {
      await processBeneficiaryTransfer(admin, userId, executionId, item, provider);
    }
  }
}

export async function previewUserSplit(
  userId: string,
  client: AdminClient = createAdminClient(),
): Promise<{ availableKobo: number; preview: SplitPreview }> {
  const availableKobo = await getLedgerAccountBalance(userId, "salary_account", client);
  const rules = await loadActiveRules(client, userId);
  return {
    availableKobo,
    preview: calculateSplit(availableKobo, rules.map(mapRule), availableKobo),
  };
}

export async function runSplitExecution(
  input: RunSplitInput,
  dependencies: { admin?: AdminClient; paymentProvider?: PaymentProvider } = {},
): Promise<SplitExecutionResult> {
  assertExecutionTriggerAllowed(input.executionType);
  await requireApprovedKyc(input.userId);
  const admin = dependencies.admin || createAdminClient();
  const provider = dependencies.paymentProvider || paystackAdapter;
  let salaryPayment: { id: string; user_id: string; amount_kobo: number | string; status: string } | null = null;
  const salaryPaymentId = input.salaryPaymentId || null;

  if (input.executionType === "automatic" || input.executionType === "admin_test") {
    if (!salaryPaymentId) throw new Error("Automatic split execution requires a confirmed salary payment.");
    const { data, error } = await admin.from("salary_payments")
      .select("id,user_id,amount_kobo,status")
      .eq("id", salaryPaymentId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (error || !data) throw new Error("Confirmed salary payment was not found.");
    if (data.status !== "successful") throw new Error("Only confirmed salary payments can execute splits.");
    salaryPayment = data;
  } else if (salaryPaymentId) {
    throw new Error("Manual split executions cannot be tied to a single salary payment.");
  }

  if ((input.executionType === "manual" || input.executionType === "scheduled") && !input.idempotencyKey) {
    throw new Error("Manual and scheduled split executions require an idempotency key.");
  }
  const executionReference = input.executionType === "automatic"
    ? `salary:${salaryPaymentId}`
    : input.executionType === "admin_test"
      ? `admin-test:${input.userId}:${salaryPaymentId}`
      : `${input.executionType}:${input.userId}:${input.idempotencyKey}`;
  const prior = await findExecution(admin, executionReference);
  if (prior && prior.user_id !== input.userId) throw new Error("Split execution reference belongs to another user.");
  if (prior && prior.status !== "pending") {
    return {
      executionId: prior.id,
      status: normalizeExecutionStatus(prior.status),
      originalSalaryKobo: minorUnits(prior.original_salary_kobo, "Original salary"),
      totalAllocatedKobo: minorUnits(prior.total_allocated_kobo, "Allocated total"),
      remainingKobo: minorUnits(prior.remaining_kobo, "Remaining balance"),
    };
  }

  const availableKobo = prior
    ? minorUnits(prior.initial_available_kobo, "Initial available balance")
    : await getLedgerAccountBalance(input.userId, "salary_account", admin);
  if (availableKobo <= 0) throw new Error("There are no unallocated salary funds available to split.");
  const originalSalaryKobo = prior
    ? minorUnits(prior.original_salary_kobo, "Original salary")
    : salaryPayment
      ? minorUnits(salaryPayment.amount_kobo, "Salary payment", false)
      : availableKobo;

  const { data: claimedId, error: claimError } = await admin.rpc("claim_split_execution", {
    p_user_id: input.userId,
    p_execution_reference: executionReference,
    p_execution_type: input.executionType,
    p_salary_payment_id: salaryPaymentId,
    p_original_salary_kobo: originalSalaryKobo,
    p_available_kobo: availableKobo,
  });
  if (claimError) {
    if (claimError.message.includes("SPLIT_EXECUTION_IN_PROGRESS")) throw new Error("Another split execution is already in progress.");
    throw new Error("Could not claim split execution.");
  }
  if (typeof claimedId !== "string") throw new Error("Database returned an invalid split execution ID.");
  const executionId = claimedId;
  try {
    const { data: execution, error: executionError } = await admin.from("split_executions")
      .select("id,user_id,execution_type,status,original_salary_kobo,initial_available_kobo,total_allocated_kobo,remaining_kobo")
      .eq("id", executionId)
      .single();
    if (executionError || !execution) throw new Error("Could not load split execution.");
    const executionRow = execution as ExecutionRow;
    if (executionRow.status !== "pending") {
      const { error: releaseError } = await admin.rpc("release_split_execution_claim", {
        p_execution_id: executionId,
      });
      if (releaseError) throw new Error("Could not release split execution claim.");
      return {
        executionId,
        status: normalizeExecutionStatus(executionRow.status),
        originalSalaryKobo: minorUnits(executionRow.original_salary_kobo, "Original salary"),
        totalAllocatedKobo: minorUnits(executionRow.total_allocated_kobo, "Allocated total"),
        remainingKobo: minorUnits(executionRow.remaining_kobo, "Remaining balance"),
      };
    }

    let items = await readExecutionItems(admin, executionId);
    if (items.length === 0) {
      const rules = await loadActiveRules(admin, input.userId);
      const preview = calculateSplit(
        minorUnits(executionRow.original_salary_kobo, "Original salary"),
        rules.map(mapRule),
        minorUnits(executionRow.initial_available_kobo, "Initial available balance"),
      );
      items = await insertExecutionItems(admin, executionId, rules, preview);
    }
    await processExecutionItems(admin, input.userId, executionId, provider, items);
    return await recalculateExecution(admin, executionId, input.userId);
  } catch (error) {
    const { error: releaseError } = await admin.rpc("release_split_execution_claim", {
      p_execution_id: executionId,
    });
    if (releaseError) throw new Error("Split execution failed and its concurrency claim could not be released.");
    throw error;
  }
}

export async function reconcileSplitTransfer(input: {
  transferReference: string;
  status: TransferStatus | "reversed";
  providerReference?: string | null;
  failureReason?: string | null;
  admin?: AdminClient;
}): Promise<void> {
  const admin = input.admin || createAdminClient();
  const { data: item, error: itemError } = await admin.from("split_execution_items")
    .select("id,execution_id,rule_id,destination_type,destination_id,priority,requested_kobo,available_kobo,allocated_kobo,status,reason,transfer_reference,provider_reference,transaction_id,ledger_reference")
    .eq("transfer_reference", input.transferReference)
    .maybeSingle();
  if (itemError || !item) throw new Error("Split transfer reference was not found.");
  const executionItems = item as ExecutionItem;
  const { data: execution, error: executionError } = await admin.from("split_executions")
    .select("user_id")
    .eq("id", executionItems.execution_id)
    .single();
  if (executionError || !execution) throw new Error("Split execution was not found.");
  const userId = execution.user_id as string;
  const targetStatus = input.status === "success" ? "success" : input.status === "pending" || input.status === "retrying" ? "pending" : "failed";

  if (executionItems.status === "failed" && targetStatus === "success") {
    await recalculateExecution(admin, executionItems.execution_id, userId, false);
    return;
  }
  if (targetStatus === "success" && executionItems.status !== "success") {
    await postTransferSettlement(admin, userId, executionItems.execution_id, executionItems);
  } else if (targetStatus === "failed" && executionItems.status !== "failed") {
    await postTransferReversal(
      admin,
      userId,
      executionItems.execution_id,
      executionItems,
      executionItems.status === "success",
    );
  }
  if (executionItems.status !== targetStatus || input.providerReference) {
    await updateTransferState(
      admin,
      executionItems,
      targetStatus,
      input.providerReference,
      input.status === "reversed" ? "reversed" : "failed",
      input.failureReason,
    );
  }
  const executionResult = await recalculateExecution(admin, executionItems.execution_id, userId, false);
  if (targetStatus === "success" || targetStatus === "failed") {
    const succeeded = targetStatus === "success";
    const failureReason = safeFailureReason(input.failureReason);
    await publishUserNotification({
      userId,
      eventKey: `beneficiary-transfer:${executionItems.id}:${targetStatus}`,
      title: succeeded ? "Beneficiary transfer completed" : "Beneficiary transfer failed",
      body: succeeded
        ? `${formatNaira(minorUnits(executionItems.requested_kobo, "Transfer amount", false))} was sent successfully to your beneficiary.`
        : `The beneficiary transfer failed or was reversed${failureReason ? `: ${failureReason}.` : "."} The reserved amount was returned to your salary account. Review the beneficiary bank details and retry the split when ready.`,
      subject: succeeded ? "Your PaySplit transfer completed" : "PaySplit transfer needs attention",
      metadata: {
        split_execution_id: executionItems.execution_id,
        split_execution_item_id: executionItems.id,
        status: targetStatus,
        amount_kobo: minorUnits(executionItems.requested_kobo, "Transfer amount", false),
        provider_reference: input.providerReference || executionItems.provider_reference,
        failure_reason: succeeded ? null : failureReason || "Paystack reported a failed or reversed transfer.",
        execution_status: executionResult.status,
      },
    });
  }
}


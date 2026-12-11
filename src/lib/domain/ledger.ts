import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type LedgerAccountType = "asset" | "liability" | "income" | "expense" | "equity";
export type LedgerDirection = "debit" | "credit";
export type LedgerTransactionType =
  | "salary_in"
  | "salary_received"
  | "wallet_allocation"
  | "beneficiary_transfer"
  | "wallet_to_salary"
  | "fee"
  | "refund"
  | "reversal";
export type LedgerTransactionStatus = "pending" | "processing" | "successful" | "failed" | "reversed" | "uncertain";

export interface LedgerEntryInput {
  accountCode: string;
  accountType: LedgerAccountType;
  direction: LedgerDirection;
  amountKobo: number;
}

export interface LedgerTransactionInput {
  userId: string;
  reference: string;
  type: LedgerTransactionType;
  amountKobo: number;
  status: LedgerTransactionStatus;
  description: string;
  entries: LedgerEntryInput[];
  provider?: string | null;
  providerReference?: string | null;
  splitExecutionId?: string | null;
  sourceReference?: string | null;
  metadata?: Record<string, unknown>;
}

export interface LedgerTransactionResult {
  transactionId: string;
  ledgerTransactionId: string;
  duplicate: boolean;
}

export interface LedgerAccountBalance {
  accountCode: string;
  balanceKobo: string;
}

export interface LedgerActivity {
  id: string;
  transactionId: string;
  reference: string;
  accountCode: string;
  direction: LedgerDirection;
  amountKobo: string;
  transactionType: string;
  status: string;
  description: string | null;
  createdAt: string;
}

function assertSafeMinorUnits(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive safe integer number of kobo.`);
  }
}

export function assertBalancedLedgerEntries(entries: LedgerEntryInput[], expectedAmountKobo: number): void {
  assertSafeMinorUnits(expectedAmountKobo, "Transaction amount");
  if (entries.length < 2) throw new Error("A ledger transaction requires at least two entries.");

  let debits = BigInt(0);
  let credits = BigInt(0);
  for (const entry of entries) {
    if (!entry.accountCode.trim()) throw new Error("Ledger account codes cannot be empty.");
    assertSafeMinorUnits(entry.amountKobo, "Ledger entry amount");
    if (entry.direction === "debit") debits += BigInt(entry.amountKobo);
    else credits += BigInt(entry.amountKobo);
  }
  if (debits !== credits || debits !== BigInt(expectedAmountKobo)) {
    throw new Error("Ledger entries must balance and equal the transaction amount.");
  }
}

export function calculateLedgerBalance(
  accountType: LedgerAccountType,
  entries: Array<Pick<LedgerEntryInput, "direction" | "amountKobo">>,
): number {
  let balance = BigInt(0);
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amountKobo) || entry.amountKobo < 0) {
      throw new Error("Ledger entry amounts must be safe integer minor units.");
    }
    const normalDebit = accountType === "asset" || accountType === "expense";
    const increases = normalDebit ? entry.direction === "debit" : entry.direction === "credit";
    balance += increases ? BigInt(entry.amountKobo) : -BigInt(entry.amountKobo);
  }
  if (balance > BigInt(Number.MAX_SAFE_INTEGER) || balance < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error("Ledger balance exceeds the safe integer range.");
  }
  return Number(balance);
}

function readRpcObject(value: unknown): LedgerTransactionResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Ledger service returned an invalid transaction result.");
  }
  const result = value as Record<string, unknown>;
  if (typeof result.transaction_id !== "string" || typeof result.ledger_transaction_id !== "string") {
    throw new Error("Ledger service returned an incomplete transaction result.");
  }
  return {
    transactionId: result.transaction_id,
    ledgerTransactionId: result.ledger_transaction_id,
    duplicate: result.duplicate === true,
  };
}

export async function postLedgerTransaction(
  input: LedgerTransactionInput,
  client: SupabaseClient = createAdminClient(),
): Promise<LedgerTransactionResult> {
  if (!input.reference.trim() || input.reference.length > 200) throw new Error("A valid ledger reference is required.");
  assertBalancedLedgerEntries(input.entries, input.amountKobo);
  const { data, error } = await client.rpc("post_ledger_transaction", {
    p_user_id: input.userId,
    p_reference: input.reference,
    p_type: input.type,
    p_amount_kobo: input.amountKobo,
    p_status: input.status,
    p_description: input.description,
    p_provider: input.provider ?? null,
    p_provider_reference: input.providerReference ?? null,
    p_split_execution_id: input.splitExecutionId ?? null,
    p_source_reference: input.sourceReference ?? null,
    p_metadata: input.metadata ?? {},
    p_entries: input.entries.map((entry) => ({
      account_code: entry.accountCode,
      account_type: entry.accountType,
      direction: entry.direction,
      amount_kobo: entry.amountKobo,
    })),
  });
  if (error) throw new Error(`Could not post ledger transaction: ${error.message}`);
  return readRpcObject(data);
}

export async function postWalletToSalary(
  userId: string,
  walletId: string,
  reference: string,
  amountKobo: number,
  client: SupabaseClient = createAdminClient(),
): Promise<LedgerTransactionResult> {
  if (!reference.trim() || reference.length > 200) throw new Error("A valid wallet transfer reference is required.");
  assertBalancedLedgerEntries([
    { accountCode: `wallet:${walletId}`, accountType: "liability", direction: "debit", amountKobo },
    { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo },
  ], amountKobo);
  const { data, error } = await client.rpc("post_wallet_to_salary", {
    p_user_id: userId,
    p_wallet_id: walletId,
    p_reference: reference,
    p_amount_kobo: amountKobo,
  });
  if (error) throw new Error(`Could not move wallet funds: ${error.message}`);
  return readRpcObject(data);
}

function parseBalance(value: unknown): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string" && /^-?\d+$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  throw new Error("Ledger service returned an invalid balance.");
}

export async function getLedgerAccountBalance(
  userId: string,
  accountCode: string,
  client: SupabaseClient = createAdminClient(),
): Promise<number> {
  const { data, error } = await client.rpc("get_ledger_account_balance", {
    p_user_id: userId,
    p_account_code: accountCode,
    p_currency: "NGN",
  });
  if (error) throw new Error(`Could not read ledger balance: ${error.message}`);
  const balance = BigInt(parseBalance(data));
  if (balance > BigInt(Number.MAX_SAFE_INTEGER) || balance < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error("Ledger balance exceeds the safe integer range.");
  }
  return Number(balance);
}

export async function getUserLedgerBalances(
  userId: string,
  client: SupabaseClient = createAdminClient(),
): Promise<LedgerAccountBalance[]> {
  const { data, error } = await client.rpc("get_user_ledger_balances", {
    p_user_id: userId,
    p_currency: "NGN",
  });
  if (error) throw new Error(`Could not read ledger balances: ${error.message}`);
  if (!Array.isArray(data)) throw new Error("Ledger service returned an invalid balance list.");
  return data.map((row: unknown) => {
    if (!row || typeof row !== "object") throw new Error("Ledger service returned an invalid balance row.");
    const item = row as Record<string, unknown>;
    if (typeof item.account_code !== "string") throw new Error("Ledger service returned an invalid account code.");
    return { accountCode: item.account_code, balanceKobo: parseBalance(item.balance_kobo) };
  });
}

export async function getLedgerAccountTransactions(
  userId: string,
  accountCode: string,
  limit = 10,
  client: SupabaseClient = createAdminClient(),
): Promise<LedgerActivity[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Ledger history limit is invalid.");
  const { data: account, error: accountError } = await client.from("ledger_accounts")
    .select("id")
    .eq("user_id", userId)
    .eq("account_code", accountCode)
    .eq("currency", "NGN")
    .maybeSingle();
  if (accountError) throw new Error("Could not load ledger account.");
  if (!account) return [];

  const { data: entriesData, error: entriesError } = await client.from("ledger_entries")
    .select("id,ledger_transaction_id,ledger_account_id,direction,amount_kobo,created_at")
    .eq("ledger_account_id", account.id)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (entriesError) throw new Error("Could not load ledger account activity.");
  const entries = (entriesData || []) as Array<{
    id: string;
    ledger_transaction_id: string;
    ledger_account_id: string;
    direction: LedgerDirection;
    amount_kobo: number | string;
    created_at: string;
  }>;
  if (entries.length === 0) return [];

  const ledgerIds = [...new Set(entries.map((entry) => entry.ledger_transaction_id))];
  const { data: ledgerData, error: ledgerError } = await client.from("ledger_transactions")
    .select("id,transaction_id,reference,description")
    .in("id", ledgerIds);
  if (ledgerError) throw new Error("Could not load ledger transaction references.");
  const ledgerTransactions = (ledgerData || []) as Array<{
    id: string;
    transaction_id: string;
    reference: string;
    description: string | null;
  }>;
  const transactionIds = [...new Set(ledgerTransactions.map((transaction) => transaction.transaction_id))];
  const { data: transactionData, error: transactionError } = await client.from("transactions")
    .select("id,type,status,description,created_at")
    .in("id", transactionIds);
  if (transactionError) throw new Error("Could not load ledger transaction details.");
  const transactions = (transactionData || []) as Array<{
    id: string;
    type: string;
    status: string;
    description: string | null;
    created_at: string;
  }>;
  const ledgerById = new Map(ledgerTransactions.map((transaction) => [transaction.id, transaction]));
  const transactionById = new Map(transactions.map((transaction) => [transaction.id, transaction]));

  return entries.flatMap((entry) => {
    const ledger = ledgerById.get(entry.ledger_transaction_id);
    const transaction = ledger ? transactionById.get(ledger.transaction_id) : undefined;
    if (!ledger || !transaction) return [];
    return [{
      id: entry.id,
      transactionId: transaction.id,
      reference: ledger.reference,
      accountCode,
      direction: entry.direction,
      amountKobo: parseBalance(entry.amount_kobo),
      transactionType: transaction.type,
      status: transaction.status,
      description: transaction.description || ledger.description,
      createdAt: transaction.created_at,
    }];
  });
}

export async function getUserLedgerActivity(
  userId: string,
  limit = 10,
  client: SupabaseClient = createAdminClient(),
): Promise<LedgerActivity[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Ledger history limit is invalid.");
  const { data: accountsData, error: accountsError } = await client.from("ledger_accounts")
    .select("id,account_code")
    .eq("user_id", userId)
    .eq("currency", "NGN");
  if (accountsError) throw new Error("Could not load user ledger accounts.");
  const accounts = (accountsData || []) as Array<{ id: string; account_code: string }>;
  if (accounts.length === 0) return [];

  const accountCodes = new Map(accounts.map((account) => [account.id, account.account_code]));
  const { data: entriesData, error: entriesError } = await client.from("ledger_entries")
    .select("id,ledger_transaction_id,ledger_account_id,direction,amount_kobo,created_at")
    .in("ledger_account_id", accounts.map((account) => account.id))
    .order("created_at", { ascending: false })
    .limit(limit);
  if (entriesError) throw new Error("Could not load recent ledger activity.");
  const entries = (entriesData || []) as Array<{
    id: string;
    ledger_transaction_id: string;
    ledger_account_id: string;
    direction: LedgerDirection;
    amount_kobo: number | string;
    created_at: string;
  }>;
  if (entries.length === 0) return [];

  const ledgerIds = [...new Set(entries.map((entry) => entry.ledger_transaction_id))];
  const { data: ledgerData, error: ledgerError } = await client.from("ledger_transactions")
    .select("id,transaction_id,reference,description")
    .in("id", ledgerIds);
  if (ledgerError) throw new Error("Could not load recent ledger references.");
  const ledgerTransactions = (ledgerData || []) as Array<{
    id: string;
    transaction_id: string;
    reference: string;
    description: string | null;
  }>;
  const transactionIds = [...new Set(ledgerTransactions.map((transaction) => transaction.transaction_id))];
  const { data: transactionData, error: transactionError } = await client.from("transactions")
    .select("id,type,status,description,created_at")
    .in("id", transactionIds)
    .eq("user_id", userId);
  if (transactionError) throw new Error("Could not load recent ledger transaction details.");
  const transactions = (transactionData || []) as Array<{
    id: string;
    type: string;
    status: string;
    description: string | null;
    created_at: string;
  }>;
  const ledgerById = new Map(ledgerTransactions.map((transaction) => [transaction.id, transaction]));
  const transactionById = new Map(transactions.map((transaction) => [transaction.id, transaction]));

  return entries.flatMap((entry) => {
    const ledger = ledgerById.get(entry.ledger_transaction_id);
    const transaction = ledger ? transactionById.get(ledger.transaction_id) : undefined;
    const accountCode = accountCodes.get(entry.ledger_account_id);
    if (!ledger || !transaction || !accountCode) return [];
    return [{
      id: entry.id,
      transactionId: transaction.id,
      reference: ledger.reference,
      accountCode,
      direction: entry.direction,
      amountKobo: parseBalance(entry.amount_kobo),
      transactionType: transaction.type,
      status: transaction.status,
      description: transaction.description || ledger.description,
      createdAt: transaction.created_at,
    }];
  });
}

export async function getUserBeneficiaryTransfersKobo(
  userId: string,
  client: SupabaseClient = createAdminClient(),
): Promise<bigint> {
  const { data, error } = await client.rpc("get_user_beneficiary_transfer_total", {
    p_user_id: userId,
  });
  if (error) throw new Error(`Could not read beneficiary transfer total: ${error.message}`);
  return BigInt(parseBalance(data));
}

import { redirect } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { TransactionsTable, type TransactionTableRow } from "@/components/transactions-table";
import { requireUser } from "@/lib/auth";
import {
  formatTransactionReference,
  formatTransactionStatus,
  getTransactionAmountDirection,
  getTransactionTypesForDirection,
} from "@/lib/ledger-display";
import { createAdminClient } from "@/lib/supabase/admin";

const transactionTypes = [
  "salary_in",
  "salary_received",
  "wallet_allocation",
  "beneficiary_transfer",
  "wallet_to_salary",
  "fee",
  "refund",
  "reversal",
] as const;
const internalWalletTypes = new Set(["wallet_allocation", "wallet_to_salary"]);
const transactionStatuses = ["pending", "processing", "successful", "failed", "reversed", "uncertain"] as const;
const pageSize = 10;
const emptyId = "00000000-0000-0000-0000-000000000000";
type QueryValue = string | string[] | undefined;
type PageSearchParams = Record<string, QueryValue>;
type SplitItem = {
  execution_id: string;
  transaction_id: string | null;
  transfer_reference: string | null;
  destination_type: "wallet" | "beneficiary";
  destination_id: string;
};

function first(value: QueryValue): string {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isOneOf<T extends readonly string[]>(value: string, values: T): value is T[number] {
  return values.some((candidate) => candidate === value);
}

function cleanLabel(value: string): string {
  return value.trim().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function walletLabel(name: string): string {
  return /\bwallet$/i.test(name) ? name : `${name} Wallet`;
}

function metadataString(value: unknown, key: string): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = (value as Record<string, unknown>)[key];
  return typeof result === "string" ? result : null;
}

async function destinationTransactionIds(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  userId: string,
  destination: string,
): Promise<string[]> {
  const [kind, id] = destination.split(":");
  if (!id || !/^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return [];

  const { data: items, error: itemsError } = await supabase.from("split_execution_items")
    .select("transaction_id,transfer_reference")
    .eq("destination_type", kind)
    .eq("destination_id", id)
    .limit(1000);
  if (itemsError) throw new Error("Could not filter transactions by destination.");
  const itemRows = items || [];
  const ids = itemRows.flatMap((item) => item.transaction_id ? [item.transaction_id] : []);
  const transferReferences = [...new Set(itemRows.flatMap((item) => item.transfer_reference ? [item.transfer_reference] : []))];
  if (transferReferences.length > 0) {
    const { data: settlementRows, error: settlementError } = await supabase.from("transactions")
      .select("id")
      .eq("user_id", userId)
      .in("source_reference", transferReferences);
    if (settlementError) throw new Error("Could not load destination settlement transactions.");
    ids.push(...(settlementRows || []).map((row) => row.id));
  }

  if (kind === "wallet") {
    const { data: walletTransactions, error: walletError } = await supabase.from("transactions")
      .select("id")
      .eq("user_id", userId)
      .eq("type", "wallet_to_salary")
      .contains("metadata", { wallet_id: id });
    if (walletError) throw new Error("Could not load wallet transfer transactions.");
    ids.push(...(walletTransactions || []).map((row) => row.id));
  }
  return [...new Set(ids)];
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const search = first(params.reference).trim().slice(0, 100);
  const rawFlow = first(params.flow);
  const flow = isOneOf(rawFlow, ["all", "in", "out"] as const) ? rawFlow : "all";
  const rawType = first(params.type);
  const rawStatus = first(params.status);
  const rawFrom = first(params.from);
  const rawTo = first(params.to);
  const rawPage = first(params.page);
  const destination = first(params.destination);
  const type = isOneOf(rawType, transactionTypes) ? rawType : "";
  const status = isOneOf(rawStatus, transactionStatuses) ? rawStatus : "";
  const from = validDate(rawFrom) ? rawFrom : "";
  const to = validDate(rawTo) ? rawTo : "";
  const requestedPage = /^\d{1,7}$/.test(rawPage) ? Math.max(1, Number(rawPage)) : 1;

  const [
    { data: wallets, error: walletsError },
    { data: beneficiaries, error: beneficiariesError },
  ] = await Promise.all([
    supabase.from("wallets").select("id,name,category").eq("user_id", user.id).order("name"),
    supabase.from("beneficiaries").select("id,name,category,bank_name,account_number_masked").eq("user_id", user.id).order("name"),
  ]);
  if (walletsError || beneficiariesError) throw new Error("Could not load transaction filter destinations.");
  const walletRows = wallets || [];
  const beneficiaryRows = beneficiaries || [];
  const walletById = new Map(walletRows.map((wallet) => [wallet.id, wallet]));
  const beneficiaryById = new Map(beneficiaryRows.map((beneficiary) => [beneficiary.id, beneficiary]));

  let destinationIds: string[] | null = null;
  if (destination) destinationIds = await destinationTransactionIds(supabase, user.id, destination);
  let matchingPublicReferenceIds: string[] | null = null;
  const publicReferenceMatch = search.match(/^PAY-(\d{8})-(\d{4})$/i);
  if (publicReferenceMatch) {
    const day = `${publicReferenceMatch[1].slice(0, 4)}-${publicReferenceMatch[1].slice(4, 6)}-${publicReferenceMatch[1].slice(6, 8)}`;
    if (validDate(day)) {
      const nextDay = new Date(`${day}T00:00:00.000Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const { data: candidates, error: candidateError } = await supabase.from("transactions")
        .select("id,created_at")
        .eq("user_id", user.id)
        .gte("created_at", `${day}T00:00:00.000Z`)
        .lt("created_at", nextDay.toISOString())
        .limit(10000);
      if (candidateError) throw new Error("Could not search public transaction references.");
      matchingPublicReferenceIds = (candidates || [])
        .filter((candidate) => formatTransactionReference(candidate.id, candidate.created_at).toLowerCase() === search.toLowerCase())
        .map((candidate) => candidate.id);
    } else {
      matchingPublicReferenceIds = [];
    }
  }

  let query = supabase.from("transactions")
    .select("id,reference,type,description,status,amount_kobo,created_at,provider,provider_reference,split_execution_id,source_reference,metadata", { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range((requestedPage - 1) * pageSize, requestedPage * pageSize - 1);
  if (type) query = query.eq("type", type);
  if (status) query = query.eq("status", status);
  if (search) {
    if (matchingPublicReferenceIds) {
      query = matchingPublicReferenceIds.length ? query.in("id", matchingPublicReferenceIds) : query.eq("id", emptyId);
    } else {
      query = query.ilike("reference", `%${search}%`);
    }
  }
  if (flow === "in") {
    query = query.in(
      "type",
      getTransactionTypesForDirection("credit").filter((t) => !internalWalletTypes.has(t)),
    );
  }
  if (flow === "out") {
    query = query.in(
      "type",
      getTransactionTypesForDirection("debit").filter((t) => !internalWalletTypes.has(t)),
    );
  }
  if (from) query = query.gte("created_at", `${from}T00:00:00.000Z`);
  if (to) {
    const endExclusive = new Date(`${to}T00:00:00.000Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    query = query.lt("created_at", endExclusive.toISOString());
  }
  if (destinationIds) query = destinationIds.length ? query.in("id", destinationIds) : query.eq("id", emptyId);
  if (matchingPublicReferenceIds?.length === 0) query = query.eq("id", emptyId);
  const { data: transactions, count, error: transactionsError } = await query;
  if (transactionsError) throw new Error("Could not load transaction history.");

  const pageCount = Math.max(1, Math.ceil((count || 0) / pageSize));
  const buildHref = (nextPage: number, nextFlow = flow) => {
    const queryParams = new URLSearchParams();
    if (search) queryParams.set("reference", search);
    if (nextFlow !== "all") queryParams.set("flow", nextFlow);
    if (type) queryParams.set("type", type);
    if (status) queryParams.set("status", status);
    if (destination) queryParams.set("destination", destination);
    if (from) queryParams.set("from", from);
    if (to) queryParams.set("to", to);
    queryParams.set("page", String(nextPage));
    return `/transactions?${queryParams.toString()}`;
  };
  if (requestedPage > pageCount) redirect(buildHref(pageCount));

  const transactionRows = transactions || [];
  const executionIds = [...new Set(transactionRows.flatMap((transaction) => transaction.split_execution_id ? [transaction.split_execution_id] : []))];
  let splitItems: SplitItem[] = [];
  if (executionIds.length > 0) {
    const { data, error } = await createAdminClient().from("split_execution_items")
      .select("execution_id,transaction_id,transfer_reference,destination_type,destination_id")
      .in("execution_id", executionIds);
    if (error) throw new Error("Could not load transaction destinations.");
    splitItems = data || [];
  }
  const splitItemByTransaction = new Map(splitItems.flatMap((item) => item.transaction_id ? [[item.transaction_id, item] as const] : []));
  const splitItemByTransfer = new Map(splitItems.flatMap((item) => item.transfer_reference
    ? [[`${item.execution_id}:${item.transfer_reference}`, item] as const]
    : []));

  const rows: TransactionTableRow[] = transactionRows.map((transaction) => {
    const linkedSplitItem = splitItemByTransaction.get(transaction.id)
      || (transaction.split_execution_id && transaction.source_reference
        ? splitItemByTransfer.get(`${transaction.split_execution_id}:${transaction.source_reference}`)
        : undefined);
    let destinationLabel = "Salary account";
    let destinationKind: TransactionTableRow["destinationKind"] = "salary";
    let category = "Salary";

    if (linkedSplitItem?.destination_type === "wallet") {
      const wallet = walletById.get(linkedSplitItem.destination_id);
      destinationLabel = wallet ? walletLabel(wallet.name) : "Wallet";
      destinationKind = "wallet";
      category = wallet ? cleanLabel(wallet.category) : "Wallet";
    } else if (linkedSplitItem?.destination_type === "beneficiary") {
      const beneficiary = beneficiaryById.get(linkedSplitItem.destination_id);
      destinationLabel = beneficiary ? `Transfer to ${beneficiary.name}` : "Beneficiary transfer";
      destinationKind = "beneficiary";
      category = beneficiary ? cleanLabel(beneficiary.category) : "Transfer";
    } else if (transaction.type === "wallet_to_salary") {
      const walletId = metadataString(transaction.metadata, "wallet_id");
      const wallet = walletId ? walletById.get(walletId) : undefined;
      destinationLabel = wallet ? `Split from ${wallet.name}` : "Salary account";
      destinationKind = wallet ? "wallet" : "salary";
      category = "Salary";
    } else if (transaction.type === "salary_in" || transaction.type === "salary_received") {
      destinationLabel = "Salary account";
      category = "Salary";
    } else if (transaction.type === "reversal") {
      destinationLabel = "Salary account";
      category = "Reversal";
    } else if (transaction.type === "fee") {
      destinationLabel = "Service provider";
      destinationKind = "other";
      category = "Fees";
    } else if (transaction.type === "refund") {
      destinationLabel = "Salary account";
      category = "Refund";
    } else if (transaction.type === "beneficiary_transfer") {
      destinationLabel = "Beneficiary transfer";
      destinationKind = "beneficiary";
      category = "Transfer";
    }

    const isInternalWalletMove =
      internalWalletTypes.has(transaction.type) || destinationKind === "wallet";

    return {
      id: transaction.id,
      reference: formatTransactionReference(transaction.id, transaction.created_at),
      rawReference: transaction.reference,
      destination: destinationLabel,
      destinationKind,
      category,
      createdAt: transaction.created_at,
      status: transaction.status,
      amountKobo: String(transaction.amount_kobo),
      direction: isInternalWalletMove ? null : getTransactionAmountDirection(transaction.type),
      type: transaction.type,
      description: transaction.description,
      provider: transaction.provider,
      providerReference: transaction.provider_reference,
    };
  });

  const exportRange = `${from ? `&from=${encodeURIComponent(from)}` : ""}${to ? `&to=${encodeURIComponent(to)}` : ""}`;
  const visiblePages = pageCount <= 6
    ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : requestedPage <= 3
      ? [1, 2, 3, 4, 5, pageCount]
      : requestedPage >= pageCount - 2
        ? [1, pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1, pageCount]
        : [1, requestedPage - 1, requestedPage, requestedPage + 1, pageCount];
  const typeOptions = transactionTypes.map((value) => ({ value, label: formatTransactionStatus(value) }));
  const statusOptions = transactionStatuses.map((value) => ({ value, label: formatTransactionStatus(value) }));
  const destinationOptions = [
    ...walletRows.map((wallet) => ({ value: `wallet:${wallet.id}`, label: walletLabel(wallet.name) })),
    ...beneficiaryRows.map((beneficiary) => ({ value: `beneficiary:${beneficiary.id}`, label: beneficiary.name })),
  ];

  return <>
    <PageHeading
      title="Transactions"
      description="Review and track your money in, money out, and wallet activity."
      action={<a href={`/api/statements/export?format=csv${exportRange}`} className="btn-primary whitespace-nowrap">Export Statement CSV</a>}
    />
    <TransactionsTable
      rows={rows}
      flow={flow}
      search={search}
      type={type}
      status={status}
      destination={destination}
      from={from}
      to={to}
      typeOptions={typeOptions}
      statusOptions={statusOptions}
      destinationOptions={destinationOptions}
      count={count || 0}
      page={requestedPage}
      pageCount={pageCount}
      pageLinks={visiblePages.map((page) => ({ page, href: buildHref(page) }))}
      previousHref={requestedPage > 1 ? buildHref(requestedPage - 1) : null}
      nextHref={requestedPage < pageCount ? buildHref(requestedPage + 1) : null}
      csvHref={`/api/statements/export?format=csv${exportRange}`}
      pdfHref={`/api/statements/export?format=pdf${exportRange}`}
      flowTabs={[
        { key: "all", label: "All", href: buildHref(1, "all") },
        { key: "in", label: "Money in", href: buildHref(1, "in") },
        { key: "out", label: "Money out", href: buildHref(1, "out") },
      ]}
    />
  </>;
}
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";

const transactionTypes = ["salary_in", "wallet_allocation", "beneficiary_transfer", "wallet_to_salary", "reversal"] as const;
const transactionStatuses = ["pending", "processing", "successful", "failed", "reversed", "uncertain"] as const;
const pageSize = 50;
type QueryValue = string | string[] | undefined;
type PageSearchParams = Record<string, QueryValue>;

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
  const rawType = first(params.type);
  const rawStatus = first(params.status);
  const rawFrom = first(params.from);
  const rawTo = first(params.to);
  const rawPage = first(params.page);
  const reference = first(params.reference).trim().slice(0, 100);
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
    supabase.from("wallets").select("id,name").eq("user_id", user.id).order("name"),
    supabase.from("beneficiaries").select("id,name,bank_name,account_number_masked").eq("user_id", user.id).order("name"),
  ]);
  if (walletsError || beneficiariesError) throw new Error("Could not load transaction filter destinations.");

  let destinationIds: string[] | null = null;
  if (destination) destinationIds = await destinationTransactionIds(supabase, user.id, destination);
  let query = supabase.from("transactions")
    .select("id,reference,type,description,status,amount_kobo,created_at", { count: "exact" })
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range((requestedPage - 1) * pageSize, requestedPage * pageSize - 1);
  if (type) query = query.eq("type", type);
  if (status) query = query.eq("status", status);
  if (reference) query = query.ilike("reference", `%${reference}%`);
  if (from) query = query.gte("created_at", `${from}T00:00:00.000Z`);
  if (to) {
    const endExclusive = new Date(`${to}T00:00:00.000Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    query = query.lt("created_at", endExclusive.toISOString());
  }
  if (destinationIds) query = destinationIds.length ? query.in("id", destinationIds) : query.eq("id", "00000000-0000-0000-0000-000000000000");
  const { data: transactions, count, error: transactionsError } = await query;
  if (transactionsError) throw new Error("Could not load transaction history.");

  const pageCount = Math.max(1, Math.ceil((count || 0) / pageSize));
  if (requestedPage > pageCount) {
    const search = new URLSearchParams();
    if (type) search.set("type", type);
    if (status) search.set("status", status);
    if (destination) search.set("destination", destination);
    if (reference) search.set("reference", reference);
    if (from) search.set("from", from);
    if (to) search.set("to", to);
    search.set("page", String(pageCount));
    redirect(`/transactions?${search.toString()}`);
  }

  const pageHref = (page: number) => {
    const search = new URLSearchParams();
    if (type) search.set("type", type);
    if (status) search.set("status", status);
    if (destination) search.set("destination", destination);
    if (reference) search.set("reference", reference);
    if (from) search.set("from", from);
    if (to) search.set("to", to);
    search.set("page", String(page));
    return `/transactions?${search.toString()}`;
  };
  const exportRange = `${from ? `&from=${encodeURIComponent(from)}` : ""}${to ? `&to=${encodeURIComponent(to)}` : ""}`;
  return <>
    <PageHeading title="Transactions" description="Filter, inspect, and download a ledger-backed history of your financial activity." />
    <form method="get" className="surface mb-5 grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
      <label className="text-sm text-muted">Type<select name="type" defaultValue={type} className="input mt-1"><option value="">All types</option>{transactionTypes.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}</select></label>
      <label className="text-sm text-muted">Status<select name="status" defaultValue={status} className="input mt-1"><option value="">All statuses</option>{transactionStatuses.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
      <label className="text-sm text-muted">Destination<select name="destination" defaultValue={destination} className="input mt-1"><option value="">All destinations</option><optgroup label="Wallets">{wallets?.map((wallet) => <option key={wallet.id} value={`wallet:${wallet.id}`}>{wallet.name}</option>)}</optgroup><optgroup label="Beneficiaries">{beneficiaries?.map((beneficiary) => <option key={beneficiary.id} value={`beneficiary:${beneficiary.id}`}>{beneficiary.name} — {beneficiary.bank_name} ({beneficiary.account_number_masked})</option>)}</optgroup></select></label>
      <label className="text-sm text-muted">Reference search<input name="reference" defaultValue={reference} className="input mt-1" maxLength={100} placeholder="Search reference" /></label>
      <label className="text-sm text-muted">From date<input type="date" name="from" defaultValue={from} className="input mt-1" /></label>
      <label className="text-sm text-muted">To date<input type="date" name="to" defaultValue={to} className="input mt-1" /></label>
      <div className="flex items-end gap-3"><button className="btn-primary" type="submit">Apply filters</button><Link href="/transactions" className="text-sm text-muted">Clear</Link></div>
      <div className="flex items-end gap-3"><a className="text-sm text-sky-700" href={`/api/statements/export?format=csv${exportRange}`}>Download CSV</a><a className="text-sm text-sky-700" href={`/api/statements/export?format=pdf${exportRange}`}>Download PDF</a></div>
    </form>

    <div className="surface overflow-hidden">
      <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-muted"><tr><th className="p-4">Description</th><th>Reference</th><th>Type</th><th>Date</th><th>Status</th><th className="p-4 text-right">Amount</th></tr></thead>
        <tbody>{transactions?.map((transaction) => <tr key={transaction.id} className="border-t border-line">
          <td className="p-4"><Link className="font-medium hover:text-sky-700" href={`/transactions/${transaction.id}`}>{transaction.description || transaction.type.replaceAll("_", " ")}</Link></td>
          <td className="text-muted">{transaction.reference}</td><td className="capitalize text-muted">{transaction.type.replaceAll("_", " ")}</td>
          <td className="text-muted">{new Date(transaction.created_at).toLocaleString("en-NG")}</td>
          <td><span className="rounded-full bg-slate-500/10 px-2 py-1 text-xs">{transaction.status}</span></td>
          <td className="p-4 text-right font-semibold">{formatNaira(String(transaction.amount_kobo))}</td>
        </tr>)}</tbody>
      </table></div>
      {!transactions?.length && <div className="p-12 text-center text-sm text-muted">No transactions match these filters.</div>}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <p>
        {count ? `Showing ${(requestedPage - 1) * pageSize + 1}-${Math.min(requestedPage * pageSize, count)} of ${count}` : "No transactions"}
      </p>
      <div className="flex items-center gap-2">
        {requestedPage > 1
          ? <Link href={pageHref(requestedPage - 1)} className="btn-secondary">Previous</Link>
          : <span className="btn-secondary cursor-not-allowed opacity-50">Previous</span>}
        <span className="px-2">Page {requestedPage} of {pageCount}</span>
        {requestedPage < pageCount
          ? <Link href={pageHref(requestedPage + 1)} className="btn-secondary">Next</Link>
          : <span className="btn-secondary cursor-not-allowed opacity-50">Next</span>}
      </div>
    </div>
  </>;
}

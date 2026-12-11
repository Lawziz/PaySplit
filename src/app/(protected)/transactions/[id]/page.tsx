import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { ReceiptActions } from "@/components/receipt-actions";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import {
  formatLedgerAccountLabel,
  getTransactionAmountDirection,
  getTransactionStatusTone,
} from "@/lib/ledger-display";
import { createAdminClient } from "@/lib/supabase/admin";

type Metadata = Record<string, unknown>;

export default async function TransactionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await requireUser();
  const { id } = await params;
  const { data: transaction, error: transactionError } = await supabase.from("transactions")
    .select("id,reference,type,description,status,amount_kobo,provider,provider_reference,split_execution_id,source_reference,metadata,created_at,updated_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (transactionError) throw new Error("Could not load transaction details.");
  if (!transaction) notFound();

  const admin = createAdminClient();
  const { data: ledger, error: ledgerError } = await admin.from("ledger_transactions")
    .select("id,reference,description,posted_at")
    .eq("transaction_id", transaction.id)
    .maybeSingle();
  if (ledgerError) throw new Error("Could not load the transaction ledger reference.");
  let ledgerEntries: Array<{ accountCode: string; direction: string; amountKobo: string }> = [];
  let walletNames = new Map<string, string>();
  if (ledger) {
    const { data: entries, error: entriesError } = await admin.from("ledger_entries")
      .select("ledger_account_id,direction,amount_kobo")
      .eq("ledger_transaction_id", ledger.id);
    if (entriesError) throw new Error("Could not load transaction ledger entries.");
    const accountIds = [...new Set((entries || []).map((entry) => entry.ledger_account_id))];
    const { data: accounts, error: accountsError } = await admin.from("ledger_accounts")
      .select("id,account_code")
      .in("id", accountIds);
    if (accountsError) throw new Error("Could not load ledger account labels.");
    const accountCodes = new Map((accounts || []).map((account) => [account.id, account.account_code]));
    ledgerEntries = (entries || []).flatMap((entry) => {
      const accountCode = accountCodes.get(entry.ledger_account_id);
      return accountCode ? [{
        accountCode,
        direction: entry.direction,
        amountKobo: String(entry.amount_kobo),
      }] : [];
    });
    const walletIds = [...new Set(ledgerEntries
      .filter((entry) => entry.accountCode.startsWith("wallet:"))
      .map((entry) => entry.accountCode.slice("wallet:".length)))];
    if (walletIds.length > 0) {
      const { data: wallets, error: walletsError } = await supabase.from("wallets")
        .select("id,name")
        .eq("user_id", user.id)
        .in("id", walletIds);
      if (walletsError) throw new Error("Could not load wallet names for ledger entries.");
      walletNames = new Map((wallets || []).map((wallet) => [wallet.id, wallet.name]));
    }
  }

  let execution: { execution_reference: string; execution_type: string; status: string } | null = null;
  if (transaction.split_execution_id) {
    const { data, error } = await supabase.from("split_executions")
      .select("execution_reference,execution_type,status")
      .eq("id", transaction.split_execution_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw new Error("Could not load split execution audit details.");
    execution = data;
  }

  const metadata = (transaction.metadata && typeof transaction.metadata === "object" && !Array.isArray(transaction.metadata)
    ? transaction.metadata
    : {}) as Metadata;
  const transactionDirection = getTransactionAmountDirection(transaction.type);
  const transactionAmountClass = transactionDirection === "credit" ? "text-emerald-700" : transactionDirection === "debit" ? "text-rose-700" : "text-slate-900";
  const statusTone = getTransactionStatusTone(transaction.status);
  const statusClass = statusTone === "success"
    ? "bg-emerald-100 text-emerald-800"
    : statusTone === "declined"
      ? "bg-rose-100 text-rose-800"
      : "bg-slate-100 text-slate-700";
  const receipt = {
    reference: transaction.reference,
    type: transaction.type,
    description: transaction.description,
    status: transaction.status,
    amountKobo: String(transaction.amount_kobo),
    createdAt: transaction.created_at,
    provider: transaction.provider,
    providerReference: transaction.provider_reference,
    ledgerEntries: ledgerEntries.map((entry) => ({
      ...entry,
      accountCode: formatLedgerAccountLabel(entry.accountCode, walletNames),
    })),
  };

  return <>
    <div className="receipt-print-hide">
      <PageHeading title="Transaction receipt" description="Transaction details and the balanced ledger entries behind this movement."
        action={<Link href="/transactions" className="btn-secondary">Back to transactions</Link>} />
    </div>
    <section className="receipt-print-area surface mx-auto max-w-3xl p-6 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-5 border-b border-line pb-5">
        <div><p className="text-sm capitalize text-muted">{transaction.type.replaceAll("_", " ")}</p><p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted">Transaction amount</p><h2 className={`mt-1 text-3xl font-bold tabular-nums ${transactionAmountClass}`}>{transactionDirection ? `${transactionDirection === "credit" ? "+" : "-"}${formatNaira(String(transaction.amount_kobo))}` : formatNaira(String(transaction.amount_kobo))}</h2><p className="mt-2 text-sm text-muted">{transaction.description || "Financial transaction"}</p></div>
        <span className={`rounded-full px-3 py-1 text-sm capitalize ${statusClass}`}>{transaction.status}</span>
      </div>
      <div className="grid gap-4 py-5 sm:grid-cols-2">
        <div><div className="text-xs text-muted">Reference</div><div className="mt-1 break-all font-medium">{transaction.reference}</div></div>
        <div><div className="text-xs text-muted">Created</div><div className="mt-1">{new Date(transaction.created_at).toLocaleString("en-NG")}</div></div>
        <div><div className="text-xs text-muted">Provider</div><div className="mt-1">{transaction.provider || "Internal ledger"}</div></div>
        <div><div className="text-xs text-muted">Provider reference</div><div className="mt-1 break-all">{transaction.provider_reference || "—"}</div></div>
        <div><div className="text-xs text-muted">Last updated</div><div className="mt-1">{new Date(transaction.updated_at).toLocaleString("en-NG")}</div></div>
        <div><div className="text-xs text-muted">Source reference</div><div className="mt-1 break-all">{transaction.source_reference || "—"}</div></div>
        {execution && <div className="sm:col-span-2"><div className="text-xs text-muted">Split execution</div><div className="mt-1 break-all">{execution.execution_reference} · {execution.execution_type} · {execution.status}</div></div>}
      </div>
      <div className="receipt-print-hide border-t border-line py-5">
        <h3 className="font-semibold">Ledger entries</h3>
        {ledgerEntries.length ? <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[450px] text-sm"><thead className="text-left text-xs text-muted"><tr><th className="py-2">Account</th><th className="text-right">Amount</th></tr></thead><tbody>{ledgerEntries.map((entry, index) => {
          const isCredit = entry.direction === "credit";
          return <tr key={`${entry.accountCode}-${index}`} className="border-t border-line">
            <td className="py-3">{formatLedgerAccountLabel(entry.accountCode, walletNames)}</td>
            <td className={`text-right font-medium ${isCredit ? "text-emerald-700" : "text-rose-700"}`}>{isCredit ? "+" : "-"}{formatNaira(entry.amountKobo)}</td>
          </tr>;
        })}</tbody></table></div>
          : <p className="mt-2 text-sm text-muted">No ledger entry is linked to this transaction.</p>}
      </div>
      <div className="receipt-print-hide border-t border-line py-5">
        <h3 className="font-semibold">Audit metadata</h3>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-50 p-4 text-xs text-slate-700">{JSON.stringify(metadata, null, 2)}</pre>
        {ledger && <p className="mt-3 text-xs text-muted">Ledger reference {ledger.reference} · posted {new Date(ledger.posted_at).toLocaleString("en-NG")}</p>}
      </div>
      <ReceiptActions receipt={receipt} />
    </section>
  </>;
}

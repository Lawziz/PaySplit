import Link from "next/link";
import { ArrowLeftRight, ArrowUpRight, Banknote, CircleAlert, Plus, Wallet } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { StatCard } from "@/components/stat-card";
import { VirtualCard } from "@/components/virtual-card";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import { getUserBeneficiaryTransfersKobo, getUserLedgerActivity, getUserLedgerBalances } from "@/lib/domain/ledger";
import {
  formatLedgerAccountLabel,
  formatTransactionDate,
  formatTransactionReference,
  formatTransactionStatus,
  getTransactionStatusTone,
} from "@/lib/ledger-display";
import { getLagosToday, nextExpectedSalaryDate } from "@/lib/domain/pay-cycle";

const kycLabels: Record<string, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  pending_review: "Pending review",
  action_required: "Action required",
  approved: "Approved",
  rejected: "Rejected",
  reverification_required: "Re-verification required",
};

function formattedDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function DashboardPage() {
  const { supabase, user } = await requireUser();
  const [
    { data: profile, error: profileError },
    { data: salaryAccount, error: salaryAccountError },
    { data: wallets, error: walletsError },
    { data: activeRules, error: rulesError },
    { data: executions, error: executionsError },
    ledgerBalances,
    ledgerActivity,
    beneficiaryTransfersKobo,
  ] = await Promise.all([
    supabase.from("profiles").select("kyc_status,first_name,expected_salary_day").eq("id", user.id).maybeSingle(),
    supabase.from("salary_accounts").select("account_name,account_number,bank_name,status").eq("user_id", user.id).maybeSingle(),
    supabase.from("wallets").select("id,name,category,archived_at").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("split_rules").select("id,name,destination_type,allocation_method,allocation_value,priority").eq("user_id", user.id).eq("status", "active").order("priority", { ascending: true }).order("created_at", { ascending: true }),
    supabase.from("split_executions").select("id,execution_reference,execution_type,status,original_salary_kobo,total_allocated_kobo,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5),
    getUserLedgerBalances(user.id),
    getUserLedgerActivity(user.id, 8),
    getUserBeneficiaryTransfersKobo(user.id),
  ]);
  if (profileError || salaryAccountError || walletsError || rulesError || executionsError) {
    throw new Error("Could not load the dashboard account summary.");
  }

  const balanceByCode = new Map(ledgerBalances.map((balance) => [balance.accountCode, BigInt(balance.balanceKobo)]));
  const walletTotal = [...balanceByCode.entries()]
    .filter(([accountCode]) => accountCode.startsWith("wallet:"))
    .reduce((sum, [, balance]) => sum + balance, BigInt(0));
  const salaryBalance = balanceByCode.get("salary_account") || BigInt(0);
  const pendingOutbound = balanceByCode.get("clearing:outbound") || BigInt(0);
  const overallBalance = salaryBalance + walletTotal + pendingOutbound;
  const greeting = profile?.first_name || user.user_metadata?.first_name || "there";
  const expectedDate = profile?.expected_salary_day
    ? nextExpectedSalaryDate(profile.expected_salary_day)
    : null;
  const daysUntilExpected = expectedDate
    ? Math.max(0, Math.round((new Date(`${expectedDate}T00:00:00.000Z`).getTime() - new Date(`${getLagosToday()}T00:00:00.000Z`).getTime()) / 86_400_000))
    : null;
  const executionRows = executions || [];
  const ruleRows = activeRules || [];
  const allWallets = wallets || [];
  const activeWallets = allWallets.filter((wallet) => wallet.archived_at === null);
  const walletNames = new Map(allWallets.map((wallet) => [wallet.id, wallet.name]));

  return <>
    <PageHeading title={`Welcome back, ${greeting}`} description="Your money overview, verified against the double-entry ledger."
      action={<Link href="/rules/new" className="btn-primary"><Plus size={17} /> Create split rule</Link>} />
    {profile?.kyc_status !== "approved" && <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-3"><CircleAlert className="mt-0.5 shrink-0 text-amber-700" /><div><div className="font-semibold">Verification: {kycLabels[profile?.kyc_status || "not_started"] || "Not started"}</div><p className="mt-1 text-sm text-slate-700">You can configure wallets and split rules, but restricted financial actions remain locked until verification is approved.</p></div></div>
      <Link href="/onboarding" className="btn-secondary whitespace-nowrap">Continue onboarding <ArrowUpRight size={15} /></Link>
    </div>}
    {profile?.kyc_status === "approved" && <div className="mb-6 flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">✓</div>
      <div><div className="font-semibold text-emerald-800">Identity verification approved</div><p className="mt-1 text-sm text-slate-700">Eligible account actions are available.</p></div>
    </div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Salary account available" value={formatNaira(salaryBalance)} note="Available balance from ledger entries" icon={Banknote} />
      <StatCard label="Allocated across wallets" value={formatNaira(walletTotal)} note="Current wallet ledger balances" icon={Wallet} />
      <StatCard label="Transferred to beneficiaries" value={formatNaira(beneficiaryTransfersKobo)} note="Confirmed outbound settlements" icon={ArrowLeftRight} />
      <StatCard label="Total overall balance" value={formatNaira(overallBalance)} note="Salary + wallets + pending outbound" icon={Banknote} />
    </div>

    <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Salary account</h2><p className="mt-1 text-xs text-muted">Your dedicated collection account</p></div><Link href="/salary-account" className="text-sm text-sky-700">View details</Link></div>
        {salaryAccount?.account_number ? <div className="mt-5">
          <VirtualCard variant="salary" className="min-h-[236px]">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75">PaySplit salary account</p><p className="mt-1 text-sm font-medium">{salaryAccount.bank_name || "Collection account"}</p></div>
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium capitalize">{salaryAccount.status.replaceAll("_", " ")}</span>
            </div>
            <div className="mt-7"><p className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/70">Account number</p><p className="mt-1 text-2xl font-semibold tracking-[0.12em]">{salaryAccount.account_number}</p><p className="mt-1 text-xs text-white/75">{salaryAccount.account_name || "Salary account"}</p></div>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-white/20 pt-4">
              <div><p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/65">Available balance</p><p className="mt-1 text-xl font-semibold">{formatNaira(salaryBalance)}</p></div>
              <div className="text-right text-xs text-white/75">
            {expectedDate ? <><span className="font-medium text-white">{daysUntilExpected === 0 ? "Expected today" : `Expected in ${daysUntilExpected} day${daysUntilExpected === 1 ? "" : "s"}`}</span><span className="ml-2">({formattedDate(expectedDate)})</span></> : "Add an expected salary day to see your next pay date."}
              </div>
            </div>
          </VirtualCard>
        </div> : <div className="mt-5 rounded-xl border border-dashed border-line p-8 text-center"><Banknote className="mx-auto text-muted" size={28} /><p className="mt-3 font-medium">{salaryAccount?.status === "provisioning" ? "Salary account is being prepared" : "Salary account not provisioned"}</p><p className="mt-1 text-sm text-muted">{salaryAccount?.status === "provisioning" ? "Your approved account is being prepared." : "Your account is provisioned after KYC approval."}</p></div>}
      </section>
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Active split rules</h2><p className="mt-1 text-xs text-muted">{ruleRows.length} active allocation{ruleRows.length === 1 ? "" : "s"}</p></div><Link href="/rules" className="text-sm text-sky-700">Manage rules</Link></div>
        {ruleRows.length ? <div className="mt-4 space-y-3">{ruleRows.slice(0, 5).map((rule) => <div key={rule.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><div className="min-w-0"><div className="truncate font-medium">{rule.name}</div><div className="text-xs capitalize text-muted">{rule.destination_type} · Priority {rule.priority}</div></div><div className="shrink-0 text-sm font-semibold">{rule.allocation_method === "percentage" ? `${rule.allocation_value}%` : formatNaira(String(rule.allocation_value))}</div></div>)}</div>
          : <p className="mt-5 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No active rules. Draft or activate rules from the Rules page.</p>}
      </section>
    </div>

    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Your wallets</h2><p className="mt-1 text-xs text-muted">Current balances from ledger entries</p></div><Link href="/wallets" className="text-sm text-sky-700">See all</Link></div>
        {activeWallets.length ? <div className="mt-4 space-y-3">{activeWallets.slice(0, 4).map((wallet) => <div key={wallet.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3"><div><div className="font-medium">{wallet.name}</div><div className="text-xs text-muted">{wallet.category}</div></div><div className="font-semibold">{formatNaira(balanceByCode.get(`wallet:${wallet.id}`) || BigInt(0))}</div></div>)}</div>
          : <div className="mt-5 rounded-xl border border-dashed border-line p-7 text-center"><Wallet className="mx-auto text-muted" size={26} /><p className="mt-3 text-sm text-muted">No wallets yet. Create one for a goal or commitment.</p><Link href="/wallets/new" className="btn-primary mt-4">Create wallet</Link></div>}
      </section>
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Recent split executions</h2><p className="mt-1 text-xs text-muted">Automatic and manual allocations</p></div><Link href="/rules" className="text-sm text-sky-700">View rules</Link></div>
        {executionRows.length ? <div className="mt-4 space-y-3">{executionRows.map((execution) => <div key={execution.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><div className="min-w-0"><div className="truncate font-medium">{execution.execution_type} split</div><div className="text-xs text-muted">{new Date(execution.created_at).toLocaleString("en-NG")}</div></div><div className="text-right"><div className="font-semibold">{formatNaira(String(execution.total_allocated_kobo))}</div><div className="text-xs capitalize text-muted">{execution.status.replaceAll("_", " ")}</div></div></div>)}</div>
          : <p className="mt-5 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No split executions yet.</p>}
      </section>
    </div>

    <section className="surface mt-5 p-5 md:p-6">
      <div className="flex items-center justify-between"><div><h2 className="font-semibold">Recent ledger activity</h2><p className="mt-1 text-xs text-muted">Every item is sourced from a posted ledger entry</p></div><Link href="/transactions" className="text-sm text-sky-700">Full history</Link></div>
      {ledgerActivity.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="text-xs text-muted"><tr><th className="py-3">Reference</th><th>Destination</th><th>Category</th><th>Date</th><th>Status</th><th className="text-right">Amount</th></tr></thead><tbody>{ledgerActivity.map((activity) => {
        const walletId = activity.accountCode.startsWith("wallet:") ? activity.accountCode.slice("wallet:".length) : null;
        const wallet = walletId ? allWallets.find((item) => item.id === walletId) : undefined;
        const category = wallet?.category || (activity.transactionType.startsWith("salary") ? "Salary" : formatTransactionStatus(activity.transactionType));
        const statusTone = getTransactionStatusTone(activity.status);
        const statusClass = statusTone === "success"
          ? "bg-emerald-100 text-emerald-800"
          : statusTone === "declined"
            ? "bg-rose-100 text-rose-800"
            : "bg-slate-100 text-slate-700";

        const isInternalWalletMove =
          activity.transactionType === "wallet_allocation" ||
          activity.transactionType === "wallet_to_salary" ||
          Boolean(walletId);
        const isCredit = !isInternalWalletMove && activity.direction === "credit";
        const amountPrefix = isInternalWalletMove ? "" : isCredit ? "+" : "-";
        const amountClass = isInternalWalletMove
          ? "text-slate-700"
          : isCredit
            ? "text-emerald-700"
            : "text-rose-700";

        return <tr key={activity.id} className="border-t border-line">
          <td className="py-4 text-xs font-medium text-slate-700" title={activity.reference}>{formatTransactionReference(activity.transactionId, activity.createdAt)}</td>
          <td className="text-muted">{wallet ? `${wallet.name}${/\bwallet$/i.test(wallet.name) ? "" : " Wallet"}` : formatLedgerAccountLabel(activity.accountCode, walletNames)}</td>
          <td><span className="rounded-lg border border-line bg-white px-2 py-1 text-xs">{category}</span></td>
          <td className="whitespace-nowrap text-xs text-muted">{formatTransactionDate(activity.createdAt)}</td>
          <td><span className={`rounded-full px-2 py-1 text-xs ${statusClass}`}>{formatTransactionStatus(activity.status)}</span></td>
          <td className={`text-right font-semibold tabular-nums ${amountClass}`}>{amountPrefix}{formatNaira(activity.amountKobo)}</td>
        </tr>;
      })}</tbody></table></div>
        : <div className="py-10 text-center text-sm text-muted">No ledger activity has been posted yet.</div>}
    </section>
  </>;
}
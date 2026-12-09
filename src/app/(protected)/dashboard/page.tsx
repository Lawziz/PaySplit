import Link from "next/link";
import { ArrowLeftRight, ArrowUpRight, Banknote, CircleAlert, Plus, Wallet } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { StatCard } from "@/components/stat-card";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import { getUserBeneficiaryTransfersKobo, getUserLedgerActivity, getUserLedgerBalances } from "@/lib/domain/ledger";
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
    supabase.from("wallets").select("id,name,category").eq("user_id", user.id).is("archived_at", null).order("created_at", { ascending: false }),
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

  return <>
    <PageHeading title={`Welcome back, ${greeting}`} description="Your money overview, verified against the double-entry ledger."
      action={<Link href="/rules/new" className="btn-primary"><Plus size={17} /> Create split rule</Link>} />
    {profile?.kyc_status !== "approved" && <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-3"><CircleAlert className="mt-0.5 shrink-0 text-amber-300" /><div><div className="font-semibold">Verification: {kycLabels[profile?.kyc_status || "not_started"] || "Not started"}</div><p className="mt-1 text-sm text-slate-300">You can configure wallets and split rules, but restricted financial actions remain locked until verification is approved.</p></div></div>
      <Link href="/onboarding" className="btn-secondary whitespace-nowrap">Continue onboarding <ArrowUpRight size={15} /></Link>
    </div>}
    {profile?.kyc_status === "approved" && <div className="mb-6 flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">✓</div>
      <div><div className="font-semibold text-emerald-200">Identity verification approved</div><p className="mt-1 text-sm text-slate-300">Eligible account actions are available.</p></div>
    </div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Salary account available" value={formatNaira(salaryBalance)} note="Available balance from ledger entries" icon={Banknote} />
      <StatCard label="Allocated across wallets" value={formatNaira(walletTotal)} note="Current wallet ledger balances" icon={Wallet} />
      <StatCard label="Transferred to beneficiaries" value={formatNaira(beneficiaryTransfersKobo)} note="Confirmed outbound settlements" icon={ArrowLeftRight} />
      <StatCard label="Total overall balance" value={formatNaira(overallBalance)} note="Salary + wallets + pending outbound" icon={Banknote} />
    </div>

    <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Salary account</h2><p className="mt-1 text-xs text-muted">Your dedicated collection account</p></div><Link href="/salary-account" className="text-sm text-sky-300">View details</Link></div>
        {salaryAccount ? <div className="mt-5 rounded-xl bg-[#0B1423] p-4">
          <div className="flex items-start justify-between gap-4"><div><div className="text-sm text-muted">{salaryAccount.bank_name}</div><div className="mt-2 text-xl font-semibold tracking-widest">{salaryAccount.account_number}</div><div className="mt-1 text-xs text-muted">{salaryAccount.account_name}</div></div><span className="rounded-full bg-sky-400/10 px-3 py-1 text-xs text-sky-300">{salaryAccount.status}</span></div>
          <div className="mt-4 border-t border-line pt-3 text-sm text-muted">
            {expectedDate ? <><span className="font-medium text-slate-100">{daysUntilExpected === 0 ? "Expected today" : `Expected in ${daysUntilExpected} day${daysUntilExpected === 1 ? "" : "s"}`}</span><span className="ml-2">({formattedDate(expectedDate)})</span></> : "Add an expected salary day to see your next pay date."}
          </div>
        </div> : <div className="mt-5 rounded-xl border border-dashed border-line p-8 text-center"><Banknote className="mx-auto text-muted" size={28} /><p className="mt-3 font-medium">Salary account not provisioned</p><p className="mt-1 text-sm text-muted">Your account is provisioned after KYC approval.</p></div>}
      </section>
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Active split rules</h2><p className="mt-1 text-xs text-muted">{ruleRows.length} active allocation{ruleRows.length === 1 ? "" : "s"}</p></div><Link href="/rules" className="text-sm text-sky-300">Manage rules</Link></div>
        {ruleRows.length ? <div className="mt-4 space-y-3">{ruleRows.slice(0, 5).map((rule) => <div key={rule.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#0B1423] p-3"><div className="min-w-0"><div className="truncate font-medium">{rule.name}</div><div className="text-xs capitalize text-muted">{rule.destination_type} · Priority {rule.priority}</div></div><div className="shrink-0 text-sm font-semibold">{rule.allocation_method === "percentage" ? `${rule.allocation_value}%` : formatNaira(String(rule.allocation_value))}</div></div>)}</div>
          : <p className="mt-5 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No active rules. Draft or activate rules from the Rules page.</p>}
      </section>
    </div>

    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Your wallets</h2><p className="mt-1 text-xs text-muted">Current balances from ledger entries</p></div><Link href="/wallets" className="text-sm text-sky-300">See all</Link></div>
        {(wallets || []).length ? <div className="mt-4 space-y-3">{wallets!.slice(0, 4).map((wallet) => <div key={wallet.id} className="flex items-center justify-between rounded-xl bg-[#0B1423] p-3"><div><div className="font-medium">{wallet.name}</div><div className="text-xs text-muted">{wallet.category}</div></div><div className="font-semibold">{formatNaira(balanceByCode.get(`wallet:${wallet.id}`) || BigInt(0))}</div></div>)}</div>
          : <div className="mt-5 rounded-xl border border-dashed border-line p-7 text-center"><Wallet className="mx-auto text-muted" size={26} /><p className="mt-3 text-sm text-muted">No wallets yet. Create one for a goal or commitment.</p><Link href="/wallets/new" className="btn-primary mt-4">Create wallet</Link></div>}
      </section>
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Recent split executions</h2><p className="mt-1 text-xs text-muted">Automatic and manual allocations</p></div><Link href="/rules" className="text-sm text-sky-300">View rules</Link></div>
        {executionRows.length ? <div className="mt-4 space-y-3">{executionRows.map((execution) => <div key={execution.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#0B1423] p-3"><div className="min-w-0"><div className="truncate font-medium">{execution.execution_type} split</div><div className="text-xs text-muted">{new Date(execution.created_at).toLocaleString("en-NG")}</div></div><div className="text-right"><div className="font-semibold">{formatNaira(String(execution.total_allocated_kobo))}</div><div className="text-xs capitalize text-muted">{execution.status.replaceAll("_", " ")}</div></div></div>)}</div>
          : <p className="mt-5 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No split executions yet.</p>}
      </section>
    </div>

    <section className="surface mt-5 p-5 md:p-6">
      <div className="flex items-center justify-between"><div><h2 className="font-semibold">Recent ledger activity</h2><p className="mt-1 text-xs text-muted">Every item is sourced from a posted ledger entry</p></div><Link href="/transactions" className="text-sm text-sky-300">Full history</Link></div>
      {ledgerActivity.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="text-xs text-muted"><tr><th className="py-3">Description</th><th>Account</th><th>Reference</th><th>Date</th><th>Direction</th><th className="text-right">Amount</th></tr></thead><tbody>{ledgerActivity.map((activity) => <tr key={activity.id} className="border-t border-line"><td className="py-4">{activity.description || activity.transactionType.replaceAll("_", " ")}</td><td className="text-muted">{activity.accountCode}</td><td className="text-muted">{activity.reference}</td><td className="text-muted">{new Date(activity.createdAt).toLocaleString("en-NG")}</td><td className="capitalize text-muted">{activity.direction}</td><td className="text-right font-medium">{formatNaira(activity.amountKobo)}</td></tr>)}</tbody></table></div>
        : <div className="py-10 text-center text-sm text-muted">No ledger activity has been posted yet.</div>}
    </section>
  </>;
}

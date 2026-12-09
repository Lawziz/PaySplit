import Link from "next/link";
import { ArrowUpRight, Banknote, CircleAlert, Plus, Wallet, ArrowLeftRight } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { StatCard } from "@/components/stat-card";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import { getUserLedgerBalances } from "@/lib/domain/ledger";

export default async function DashboardPage() {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: salaryAccount }, { data: wallets }, { data: txns }, { count: rulesCount }, ledgerBalances] = await Promise.all([
    supabase.from("profiles").select("kyc_status,first_name").eq("id", user.id).maybeSingle(),
    supabase.from("salary_accounts").select("account_name,account_number,bank_name,status").eq("user_id", user.id).maybeSingle(),
    supabase.from("wallets").select("id,name,category").eq("user_id", user.id).is("archived_at", null).order("created_at", {ascending:false}),
    supabase.from("transactions").select("id,reference,type,status,amount_kobo,created_at,description").eq("user_id", user.id).order("created_at", {ascending:false}).limit(5),
    supabase.from("split_rules").select("id", {count:"exact",head:true}).eq("user_id", user.id),
    getUserLedgerBalances(user.id, supabase),
  ]);

  const balanceByCode = new Map(ledgerBalances.map((balance) => [balance.accountCode, BigInt(balance.balanceKobo)]));
  const walletTotal = [...balanceByCode.entries()]
    .filter(([accountCode]) => accountCode.startsWith("wallet:"))
    .reduce((sum, [, balance]) => sum + balance, BigInt(0));
  const salaryBalance = balanceByCode.get("salary_account") || BigInt(0);
  const greeting = profile?.first_name || user.user_metadata?.first_name || "there";

  return <>
    <PageHeading title={`Welcome back, ${greeting}`} description="Here's what's happening with your salary and allocations."
      action={<Link href="/rules/new" className="btn-primary"><Plus size={17}/> Create split rule</Link>} />
    {profile?.kyc_status !== "approved" && <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-3"><CircleAlert className="mt-0.5 shrink-0 text-amber-300"/><div><div className="font-semibold">Complete your account verification</div><p className="mt-1 text-sm text-slate-300">You can configure your wallets and split rules, but restricted financial actions remain locked until verification is approved.</p></div></div>
      <Link href="/onboarding" className="btn-secondary whitespace-nowrap">Continue onboarding <ArrowUpRight size={15}/></Link>
    </div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Salary account balance" value={formatNaira(salaryBalance)} note="Derived from confirmed ledger entries" icon={Banknote}/>
      <StatCard label="Total wallet balance" value={formatNaira(walletTotal)} note="Derived from balanced ledger entries" icon={Wallet}/>
      <StatCard label="Active split rules" value={String(rulesCount || 0)} note="Your current allocation instructions" icon={ArrowLeftRight}/>
      <StatCard label="Salary received" value="—" note="No confirmed period total yet" icon={Banknote}/>
    </div>
    <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Salary account</h2><p className="mt-1 text-xs text-muted">Your dedicated collection account</p></div><Link href="/salary-account" className="text-sm text-sky-300">View details</Link></div>
        {salaryAccount ? <div className="mt-5 rounded-xl bg-[#0B1423] p-4"><div className="text-sm text-muted">{salaryAccount.bank_name}</div><div className="mt-2 text-xl font-semibold tracking-widest">{salaryAccount.account_number}</div><div className="mt-1 text-xs text-muted">{salaryAccount.account_name}</div><span className="mt-4 inline-flex rounded-full bg-sky-400/10 px-3 py-1 text-xs text-sky-300">{salaryAccount.status}</span></div>
        : <div className="mt-5 rounded-xl border border-dashed border-line p-8 text-center"><Banknote className="mx-auto text-muted" size={28}/><p className="mt-3 font-medium">Salary account not provisioned</p><p className="mt-1 text-sm text-muted">Account provisioning will be enabled after provider configuration and eligibility checks.</p></div>}
      </section>
      <section className="surface p-5 md:p-6">
        <div className="flex items-center justify-between"><div><h2 className="font-semibold">Your wallets</h2><p className="mt-1 text-xs text-muted">Purpose-based money organisation</p></div><Link href="/wallets" className="text-sm text-sky-300">See all</Link></div>
        {(wallets || []).length ? <div className="mt-4 space-y-3">{wallets!.slice(0,4).map(w=><div key={w.id} className="flex items-center justify-between rounded-xl bg-[#0B1423] p-3"><div><div className="font-medium">{w.name}</div><div className="text-xs text-muted">{w.category}</div></div><div className="font-semibold">{formatNaira(balanceByCode.get(`wallet:${w.id}`) || BigInt(0))}</div></div>)}</div>
        : <div className="mt-5 rounded-xl border border-dashed border-line p-7 text-center"><Wallet className="mx-auto text-muted" size={26}/><p className="mt-3 text-sm text-muted">No wallets yet. Create one for a goal or commitment.</p><Link href="/wallets/new" className="btn-primary mt-4">Create wallet</Link></div>}
      </section>
    </div>
    <section className="surface mt-5 p-5 md:p-6">
      <div className="flex items-center justify-between"><div><h2 className="font-semibold">Recent transactions</h2><p className="mt-1 text-xs text-muted">Confirmed and pending financial activity</p></div><Link href="/transactions" className="text-sm text-sky-300">View history</Link></div>
      {(txns || []).length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs text-muted"><tr><th className="py-3">Description</th><th>Reference</th><th>Date</th><th>Status</th><th className="text-right">Amount</th></tr></thead><tbody>{txns!.map(t=><tr key={t.id} className="border-t border-line"><td className="py-4">{t.description || t.type}</td><td className="text-muted">{t.reference}</td><td className="text-muted">{new Date(t.created_at).toLocaleDateString("en-NG")}</td><td><span className="rounded-full bg-slate-500/10 px-2 py-1 text-xs">{t.status}</span></td><td className="text-right font-medium">{formatNaira(String(t.amount_kobo))}</td></tr>)}</tbody></table></div>
      : <div className="py-10 text-center text-sm text-muted">No transactions yet. Confirmed salary receipts and subsequent movements will appear here.</div>}
    </section>
  </>;
}
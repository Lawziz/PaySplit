import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { VirtualCard } from "@/components/virtual-card";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import { getUserLedgerBalances } from "@/lib/domain/ledger";

export default async function WalletsPage() {
  const { supabase, user } = await requireUser();
  const [{ data }, ledgerBalances] = await Promise.all([
    supabase.from("wallets").select("id,name,category,description,target_kobo").eq("user_id",user.id).is("archived_at",null).order("created_at",{ascending:false}),
    getUserLedgerBalances(user.id, supabase),
  ]);
  const balanceByCode = new Map(ledgerBalances.map((balance) => [balance.accountCode, balance.balanceKobo]));
  return <>
    <PageHeading title="Wallets" description="Organise money into purpose-based goals and commitments." action={<Link href="/wallets/new" className="btn-primary"><Plus size={17}/> Create wallet</Link>}/>
    {data?.length ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.map((wallet) => <Link href={`/wallets/${wallet.id}`} key={wallet.id} className="block transition-transform hover:-translate-y-0.5">
      <VirtualCard category={wallet.category} className="min-h-[236px]">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75">PaySplit wallet</p><p className="mt-1 text-sm font-medium text-white/90">{wallet.category}</p></div>
          <span className="rounded-xl border border-white/20 bg-white/10 p-2.5 text-white"><Wallet size={19} aria-hidden="true" /></span>
        </div>
        <div className="mt-7">
          <h2 className="truncate text-lg font-semibold">{wallet.name}</h2>
          <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-white/70">Available balance</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight">{formatNaira(balanceByCode.get(`wallet:${wallet.id}`) || "0")}</p>
        </div>
        <div className="mt-5 border-t border-white/20 pt-3 text-xs font-medium text-white/75">{wallet.target_kobo ? `Goal target · ${formatNaira(String(wallet.target_kobo))}` : "Purpose-based wallet"}</div>
      </VirtualCard>
    </Link>)}</div> : <div className="surface py-16 text-center"><Wallet className="mx-auto text-muted" size={34}/><h2 className="mt-4 text-lg font-semibold">Your wallets start here</h2><p className="mx-auto mt-2 max-w-sm text-sm text-muted">Create a wallet for rent, savings, emergencies, bills or any goal you want to organise.</p><Link href="/wallets/new" className="btn-primary mt-5">Create your first wallet</Link></div>}
  </>;
}
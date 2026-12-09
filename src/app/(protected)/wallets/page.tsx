import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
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
    {data?.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.map(w=><Link href={`/wallets/${w.id}`} key={w.id} className="surface p-5 transition hover:border-sky-500/50"><div className="flex justify-between"><span className="rounded-xl bg-[#1C3552] p-3 text-sky-300"><Wallet/></span><span className="text-xs text-muted">{w.category}</span></div><h2 className="mt-5 font-semibold">{w.name}</h2><div className="mt-2 text-2xl font-bold">{formatNaira(balanceByCode.get(`wallet:${w.id}`) || "0")}</div><p className="mt-2 text-xs text-muted">{w.target_kobo ? `Target ${formatNaira(String(w.target_kobo))}` : "No target set"}</p></Link>)}</div> : <div className="surface py-16 text-center"><Wallet className="mx-auto text-muted" size={34}/><h2 className="mt-4 text-lg font-semibold">Your wallets start here</h2><p className="mx-auto mt-2 max-w-sm text-sm text-muted">Create a wallet for rent, savings, emergencies, bills or any goal you want to organise.</p><Link href="/wallets/new" className="btn-primary mt-5">Create your first wallet</Link></div>}
  </>;
}
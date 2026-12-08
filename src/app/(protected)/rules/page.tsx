import Link from "next/link";
import { Plus, GitBranch } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";

export default async function RulesPage(){
 const {supabase,user}=await requireUser();
 const {data}=await supabase.from("split_rules").select("id,name,destination_type,allocation_method,allocation_value,priority,status,wallets(name),beneficiaries(name)").eq("user_id",user.id).order("priority").order("created_at");
 return <><PageHeading title="Split rules" description="Your instructions for allocating confirmed salary." action={<Link href="/rules/new" className="btn-primary"><Plus size={17}/> Create rule</Link>}/>
 {data?.length?<div className="surface divide-y divide-line">{data.map((r:any)=><div key={r.id} className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="font-semibold">{r.name}</div><div className="mt-1 text-xs text-muted">{r.destination_type==="wallet"?r.wallets?.name:r.beneficiaries?.name} · Priority {r.priority}</div></div><div className="flex items-center gap-5"><div className="text-sm font-semibold">{r.allocation_method==="percentage"?`${r.allocation_value}%`:formatNaira(Number(r.allocation_value))}</div><span className="rounded-full bg-slate-500/10 px-3 py-1 text-xs capitalize text-slate-300">{r.status}</span></div></div>)}</div>:<div className="surface py-16 text-center"><GitBranch className="mx-auto text-muted" size={34}/><h2 className="mt-4 text-lg font-semibold">No split rules yet</h2><p className="mt-2 text-sm text-muted">Create an instruction for a wallet or beneficiary. Rules only execute after eligible salary funds are confirmed.</p><Link href="/rules/new" className="btn-primary mt-5">Create your first rule</Link></div>}
 </>;
}
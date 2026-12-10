import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";

export default async function BeneficiariesPage() {
  const {supabase,user}=await requireUser();
  const {data,error}=await supabase.from("beneficiaries").select("id,name,category,bank_name,account_name,account_number_masked,verification_status").eq("user_id",user.id).is("archived_at",null).order("created_at",{ascending:false});
  if(error)throw new Error("Could not load beneficiaries.");
  return <>
    <PageHeading title="Beneficiaries" description="Manage the people and accounts you may want to pay." action={<Link href="/beneficiaries/new" className="btn-primary"><Plus size={17}/> Add beneficiary</Link>}/>
    {data?.length ? <div className="surface divide-y divide-line">{data.map(b=><Link href={`/beneficiaries/${b.id}`} key={b.id} className="flex items-center justify-between p-5 hover:bg-slate-50"><div><div className="font-semibold">{b.name}</div><div className="mt-1 text-xs text-muted">{b.bank_name} · {b.account_number_masked} · {b.category}</div>{b.account_name&&<div className="mt-1 text-xs text-muted">Verified account: {b.account_name}</div>}</div><span className="text-xs capitalize text-emerald-700">{b.verification_status}</span></Link>)}</div> : <div className="surface py-16 text-center"><Users className="mx-auto text-muted" size={34}/><h2 className="mt-4 text-lg font-semibold">No beneficiaries saved</h2><p className="mt-2 text-sm text-muted">Add a beneficiary when you are ready to configure an external payment destination.</p><Link href="/beneficiaries/new" className="btn-primary mt-5">Add beneficiary</Link></div>}
  </>;
}
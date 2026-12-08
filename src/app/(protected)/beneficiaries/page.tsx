import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";

export default async function BeneficiariesPage() {
  const {supabase,user}=await requireUser();
  const {data}=await supabase.from("beneficiaries").select("id,name,category,bank_name,account_number_masked").eq("user_id",user.id).is("archived_at",null).order("created_at",{ascending:false});
  return <>
    <PageHeading title="Beneficiaries" description="Manage the people and accounts you may want to pay." action={<Link href="/beneficiaries/new" className="btn-primary"><Plus size={17}/> Add beneficiary</Link>}/>
    {data?.length ? <div className="surface divide-y divide-line">{data.map(b=><div key={b.id} className="flex items-center justify-between p-5"><div><div className="font-semibold">{b.name}</div><div className="mt-1 text-xs text-muted">{b.bank_name} · {b.account_number_masked} · {b.category}</div></div><span className="text-xs text-muted">Saved</span></div>)}</div> : <div className="surface py-16 text-center"><Users className="mx-auto text-muted" size={34}/><h2 className="mt-4 text-lg font-semibold">No beneficiaries saved</h2><p className="mt-2 text-sm text-muted">Add a beneficiary when you're ready to configure an external payment destination.</p><Link href="/beneficiaries/new" className="btn-primary mt-5">Add beneficiary</Link></div>}
  </>;
}
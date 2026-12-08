import {Copy} from "lucide-react";
import {PageHeading} from "@/components/page-heading";
import {requireUser} from "@/lib/auth";
export default async function SalaryAccountPage(){
 const {supabase,user}=await requireUser();
 const {data}=await supabase.from("salary_accounts").select("*").eq("user_id",user.id).maybeSingle();
 return <><PageHeading title="Salary account" description="Your dedicated collection account for confirmed salary payments."/>
 <div className="surface max-w-2xl p-6">{data?<><div className="eyebrow">Account details</div><h2 className="mt-2 text-xl font-semibold">{data.bank_name}</h2><div className="mt-6 space-y-4"><div><div className="text-xs text-muted">Account name</div><div className="mt-1">{data.account_name}</div></div><div><div className="text-xs text-muted">Account number</div><div className="mt-1 text-2xl font-bold tracking-widest">{data.account_number}</div></div><div><div className="text-xs text-muted">Status</div><div className="mt-1 capitalize">{data.status}</div></div></div></>:<><h2 className="text-lg font-semibold">No salary account yet</h2><p className="mt-2 text-sm text-muted">A dedicated virtual collection account can only be provisioned after KYC approval and confirmation that the selected provider supports this PaySplit use case.</p><p className="mt-4 rounded-xl bg-amber-400/10 p-3 text-xs text-amber-200">Provider integration is intentionally disabled until the Paystack account and virtual-account product capability are verified. No account details are fabricated.</p></>}</div></>;
}
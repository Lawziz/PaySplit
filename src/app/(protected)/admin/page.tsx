import {redirect} from "next/navigation";
import {PageHeading} from "@/components/page-heading";
import {requireAdmin} from "@/lib/auth";
export default async function AdminPage(){
 const {supabase}=await requireAdmin();
 const [{count:users},{count:verified},{count:unverified}]=await Promise.all([
  supabase.from("profiles").select("id",{count:"exact",head:true}),
  supabase.from("profiles").select("id",{count:"exact",head:true}).eq("kyc_status","approved"),
  supabase.from("profiles").select("id",{count:"exact",head:true}).neq("kyc_status","approved")
 ]);
 return <><PageHeading title="Admin overview" description="Restricted platform operations and test controls."/><div className="grid gap-4 sm:grid-cols-3">{[["Registered users",users||0],["Verified users",verified||0],["Unverified users",unverified||0]].map(([label,value])=><div className="surface p-5" key={String(label)}><div className="text-sm text-muted">{label}</div><div className="mt-3 text-3xl font-bold">{value}</div></div>)}</div><div className="surface mt-5 p-5"><h2 className="font-semibold">Provider test pay-ins</h2><p className="mt-2 text-sm text-muted">Not enabled. The PRD requires a confirmed provider pay-in event and a real provider reference; this codebase will not fabricate a successful salary receipt.</p></div></>;
}
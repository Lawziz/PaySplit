import {PageHeading} from "@/components/page-heading";
import {requireUser} from "@/lib/auth";
export default async function SettingsPage(){
 const {supabase,user}=await requireUser();
 const {data}=await supabase.from("profiles").select("first_name,last_name,phone,country,kyc_status").eq("id",user.id).maybeSingle();
 return <><PageHeading title="Settings" description="Your profile, security and notification preferences."/><div className="surface max-w-2xl divide-y divide-line">
 <div className="p-5"><div className="text-sm text-muted">Name</div><div className="mt-1 font-medium">{[data?.first_name,data?.last_name].filter(Boolean).join(" ")||"Not set"}</div></div>
 <div className="p-5"><div className="text-sm text-muted">Email</div><div className="mt-1 font-medium">{user.email}</div></div>
 <div className="p-5"><div className="text-sm text-muted">Phone</div><div className="mt-1 font-medium">{data?.phone||"Not set"}</div></div>
 <div className="p-5"><div className="text-sm text-muted">Country</div><div className="mt-1 font-medium">{data?.country||"Not set"}</div></div>
 <div className="p-5"><div className="text-sm text-muted">KYC status</div><div className="mt-1 font-medium capitalize">{data?.kyc_status||"Not started"}</div></div>
 <div className="p-5"><a href="/onboarding" className="text-sm text-sky-300">Update profile and onboarding →</a></div>
 </div></>;
}
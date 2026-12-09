import {PageHeading} from "@/components/page-heading";
import {requireUser} from "@/lib/auth";
export default async function NotificationsPage(){
 const {supabase,user}=await requireUser();
 const {data}=await supabase.from("notifications").select("id,title,body,created_at,read_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(50);
 return <><PageHeading title="Notifications" description="Important updates about your account and transactions."/><div className="surface divide-y divide-line">{data?.map(n=><div key={n.id} className="p-5"><div className="flex justify-between gap-4"><div className="font-semibold">{n.title}</div><span className="text-xs text-muted">{new Date(n.created_at).toLocaleDateString("en-NG")}</span></div><p className="mt-1 text-sm text-muted">{n.body}</p></div>)}{!data?.length&&<div className="p-12 text-center text-sm text-muted">You are all caught up. No notifications yet.</div>}</div></>;
}
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
export default async function TransactionsPage(){
 const {supabase,user}=await requireUser();
 const {data}=await supabase.from("transactions").select("id,reference,type,description,status,amount_kobo,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(100);
 return <><PageHeading title="Transactions" description="A traceable history of salary receipts and financial movements."/>
 <div className="surface overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-[#0C1524] text-xs text-muted"><tr><th className="p-4">Description</th><th>Reference</th><th>Type</th><th>Date</th><th>Status</th><th className="p-4 text-right">Amount</th></tr></thead><tbody>{data?.map(t=><tr key={t.id} className="border-t border-line"><td className="p-4">{t.description||t.type}</td><td className="text-muted">{t.reference}</td><td className="capitalize text-muted">{t.type.replaceAll("_"," ")}</td><td className="text-muted">{new Date(t.created_at).toLocaleString("en-NG")}</td><td><span className="rounded-full bg-slate-500/10 px-2 py-1 text-xs">{t.status}</span></td><td className="p-4 text-right font-semibold">{formatNaira(Number(t.amount_kobo))}</td></tr>)}</tbody></table></div>
 {!data?.length&&<div className="p-12 text-center text-sm text-muted">No transaction records yet.</div>}</div></>;
}
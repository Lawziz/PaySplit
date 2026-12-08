"use client";
import {useMemo,useState} from "react";
import {useRouter} from "next/navigation";
type Destination={id:string;name:string};
export function RuleForm({wallets,beneficiaries}:{wallets:Destination[];beneficiaries:Destination[]}){
 const [type,setType]=useState<"wallet"|"beneficiary">("wallet");const [method,setMethod]=useState<"fixed"|"percentage">("fixed");
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);const router=useRouter();
 const destinations=useMemo(()=>type==="wallet"?wallets:beneficiaries,[type,wallets,beneficiaries]);
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");const f=new FormData(e.currentTarget);
 const res=await fetch("/api/split-rules",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:f.get("name"),destinationType:type,destinationId:f.get("destinationId"),method,value:f.get("value"),priority:f.get("priority")})});
 const body=await res.json();if(!res.ok)setError(body.error||"Could not save rule.");else router.push("/rules");setBusy(false);}
 return <form onSubmit={submit} className="surface max-w-2xl space-y-5 p-6">
 <label className="block text-sm">Rule name<input name="name" required maxLength={60} className="input mt-2" placeholder="e.g. Monthly rent"/></label>
 <div><div className="mb-2 text-sm">Destination type</div><div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setType("wallet")} className={`rounded-xl border p-3 text-sm ${type==="wallet"?"border-accent bg-accent/10":"border-line"}`}>Wallet</button><button type="button" onClick={()=>setType("beneficiary")} className={`rounded-xl border p-3 text-sm ${type==="beneficiary"?"border-accent bg-accent/10":"border-line"}`}>Beneficiary</button></div></div>
 <label className="block text-sm">Select destination<select name="destinationId" required className="input mt-2"><option value="">Choose a destination</option>{destinations.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
 <div><div className="mb-2 text-sm">Allocation method</div><div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setMethod("fixed")} className={`rounded-xl border p-3 text-sm ${method==="fixed"?"border-accent bg-accent/10":"border-line"}`}>Fixed amount (₦)</button><button type="button" onClick={()=>setMethod("percentage")} className={`rounded-xl border p-3 text-sm ${method==="percentage"?"border-accent bg-accent/10":"border-line"}`}>Percentage (%)</button></div></div>
 <label className="block text-sm">{method==="fixed"?"Amount (₦)":"Percentage of original salary"}<input name="value" required type="number" min="0.01" max={method==="percentage"?100:undefined} step={method==="percentage"?"0.01":"0.01"} className="input mt-2"/></label>
 <label className="block text-sm">Priority<select name="priority" className="input mt-2">{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>{i+1}{i===0?" — highest":i===9?" — lowest":""}</option>)}</select></label>
 <p className="rounded-xl bg-sky-400/10 p-3 text-xs text-sky-200">Priority 1 runs first. Percentage requests are calculated from the original confirmed salary amount. A destination can have only one split rule.</p>
 {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}<button disabled={busy||destinations.length===0} className="btn-primary">{busy?"Saving…":"Save split rule"}</button>
 {destinations.length===0&&<p className="text-xs text-amber-200">Create a {type} first before adding a rule.</p>}
 </form>;
}
"use client";
import {useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {koboToNairaInput} from "@/lib/money";
type Destination={id:string;name:string};
type EditableRule={id:string;name:string;destination_type:"wallet"|"beneficiary";destination_id:string;allocation_method:"fixed"|"percentage";allocation_value:string|number;priority:number};
export function RuleForm({wallets,beneficiaries,rule,destinationName}:{wallets:Destination[];beneficiaries:Destination[];rule?:EditableRule;destinationName?:string}){
 const [type,setType]=useState<"wallet"|"beneficiary">(rule?.destination_type||"wallet");const [method,setMethod]=useState<"fixed"|"percentage">(rule?.allocation_method||"fixed");
 const [allocationInput,setAllocationInput]=useState(rule?rule.allocation_method==="fixed"?koboToNairaInput(rule.allocation_value):String(rule.allocation_value):"");
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);const router=useRouter();
 const destinations=useMemo(()=>type==="wallet"?wallets:beneficiaries,[type,wallets,beneficiaries]);
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");const f=new FormData(e.currentTarget);
 try{const res=await fetch(rule?`/api/split-rules/${rule.id}`:"/api/split-rules",{method:rule?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(rule?{name:f.get("name"),method,value:f.get("value"),priority:f.get("priority")}:{name:f.get("name"),destinationType:type,destinationId:f.get("destinationId"),method,value:f.get("value"),priority:f.get("priority")})});
 const body=await res.json();if(!res.ok){setError(body.error||"Could not save rule.");return;}router.push(rule?`/rules/${rule.id}`:"/rules");router.refresh();}catch{setError("Could not save rule. Check your connection and try again.");}finally{setBusy(false);}}
 return <form onSubmit={submit} className="surface max-w-2xl space-y-5 p-6">
 <label className="block text-sm">Rule name<input name="name" required maxLength={60} defaultValue={rule?.name} className="input mt-2" placeholder="e.g. Monthly rent"/></label>
 {!rule&&<><div><div className="mb-2 text-sm">Destination type</div><div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setType("wallet")} className={`rounded-xl border p-3 text-sm ${type==="wallet"?"border-accent bg-accent/10":"border-line"}`}>Wallet</button><button type="button" onClick={()=>setType("beneficiary")} className={`rounded-xl border p-3 text-sm ${type==="beneficiary"?"border-accent bg-accent/10":"border-line"}`}>Beneficiary</button></div></div>
 <label className="block text-sm">Select destination<select name="destinationId" required className="input mt-2"><option value="">Choose a destination</option>{destinations.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label></>}
 {rule&&<div className="rounded-xl border border-line p-4 text-sm"><p className="text-xs text-muted">Destination</p><p className="mt-1">{destinationName||"Linked destination"}</p><p className="mt-1 text-xs capitalize text-muted">{type}</p></div>}
 <div><div className="mb-2 text-sm">Allocation method</div><div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setMethod("fixed")} className={`rounded-xl border p-3 text-sm ${method==="fixed"?"border-accent bg-accent/10":"border-line"}`}>Fixed amount (₦)</button><button type="button" onClick={()=>setMethod("percentage")} className={`rounded-xl border p-3 text-sm ${method==="percentage"?"border-accent bg-accent/10":"border-line"}`}>Percentage (%)</button></div></div>
 <label className="block text-sm">{method==="fixed"?"Amount (₦)":"Percentage of original salary"}<input name="value" value={allocationInput} onChange={(event)=>setAllocationInput(event.target.value)} required type="number" min="0.01" max={method==="percentage"?100:undefined} step="0.01" className="input mt-2"/></label>
 <label className="block text-sm">Priority<select name="priority" defaultValue={rule?.priority||1} className="input mt-2">{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>{i+1}{i===0?" — highest":i===9?" — lowest":""}</option>)}</select></label>
 <p className="rounded-xl bg-sky-400/10 p-3 text-xs text-sky-200">Priority 1 runs first. Percentage requests are calculated from the original confirmed salary amount. A destination can have only one split rule.</p>
 {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}<button disabled={busy||(!rule&&destinations.length===0)} className="btn-primary">{busy?"Saving…":rule?"Save changes":"Save split rule"}</button>
 {!rule&&destinations.length===0&&<p className="text-xs text-amber-200">Create a {type} first before adding a rule.</p>}
 </form>;
}
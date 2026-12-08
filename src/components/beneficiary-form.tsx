"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
export function BeneficiaryForm(){
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);const router=useRouter();
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");const f=new FormData(e.currentTarget);
 const res=await fetch("/api/beneficiaries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:f.get("name"),category:f.get("category"),bankName:f.get("bankName"),bankCode:f.get("bankCode"),accountNumber:f.get("accountNumber"),narration:f.get("narration")})});
 const body=await res.json();if(!res.ok)setError(body.error||"Could not save beneficiary.");else router.push("/beneficiaries");setBusy(false);}
 return <form onSubmit={submit} className="surface max-w-2xl space-y-5 p-6">
 <label className="block text-sm">Beneficiary name<input name="name" required className="input mt-2"/></label>
 <label className="block text-sm">Category<select name="category" className="input mt-2">{["Family","Personal","Rent","Utilities","Education","Bills","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
 <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm">Bank name<input name="bankName" required className="input mt-2"/></label><label className="block text-sm">Bank code<input name="bankCode" required className="input mt-2" placeholder="Provider bank code"/></label></div>
 <label className="block text-sm">Account number<input name="accountNumber" required inputMode="numeric" pattern="[0-9]{10}" maxLength={10} className="input mt-2"/></label>
 <label className="block text-sm">Payment narration (optional)<input name="narration" maxLength={100} className="input mt-2"/></label>
 <p className="rounded-xl bg-amber-400/10 p-3 text-xs text-amber-200">Account-name lookup is not enabled until the approved payment provider's bank-resolution API is configured. Do not send money based only on an unverified account number.</p>
 {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}<button disabled={busy} className="btn-primary">{busy?"Saving…":"Save beneficiary"}</button>
 </form>;
}
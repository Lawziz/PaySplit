"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const categories = ["Savings","Emergency","Rent","Bills","Education","Travel","Investment","Other"];
export function WalletForm() {
  const [error,setError] = useState(""); const [busy,setBusy] = useState(false); const router=useRouter();
  async function submit(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const form = new FormData(e.currentTarget);
    const res = await fetch("/api/wallets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
      name:form.get("name"),category:form.get("category"),description:form.get("description"),
      targetAmount:form.get("targetAmount") || null
    })});
    const body=await res.json();
    if(!res.ok) setError(body.error || "Could not create wallet.");
    else router.push("/wallets");
    setBusy(false);
  }
  return <form onSubmit={submit} className="surface max-w-2xl space-y-5 p-6">
    <label className="block text-sm">Wallet name<input name="name" required maxLength={60} placeholder="e.g. Emergency fund" className="input mt-2"/></label>
    <label className="block text-sm">Category<select name="category" className="input mt-2">{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label className="block text-sm">Target amount (₦, optional)<input name="targetAmount" type="number" min="1" step="0.01" placeholder="e.g. 500000" className="input mt-2"/></label>
    <label className="block text-sm">Description (optional)<textarea name="description" rows={3} maxLength={240} className="input mt-2" placeholder="What is this wallet for?"/></label>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    <button disabled={busy} className="btn-primary">{busy?"Saving…":"Save wallet"}</button>
  </form>;
}
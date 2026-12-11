"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { koboToNairaInput } from "@/lib/money";

const categories = ["Savings", "Emergency", "Rent", "Bills", "Education", "Travel", "Investment", "Other"];

type WalletInput = {
  id: string;
  name: string;
  category: string;
  description: string | null;
  target_kobo: number | string | null;
};

export function WalletForm({ wallet }: { wallet?: WalletInput }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(wallet ? `/api/wallets/${wallet.id}` : "/api/wallets", {
        method: wallet ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          category: form.get("category"),
          description: form.get("description"),
          targetAmount: form.get("targetAmount") || null,
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not save wallet.");
        return;
      }
      if (wallet) router.push(`/wallets/${wallet.id}`);
      else router.replace("/wallets");
      router.refresh();
    } catch {
      setError("Could not save wallet. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="surface max-w-2xl space-y-5 p-6">
    <label className="block text-sm">Wallet name<input name="name" required maxLength={60} defaultValue={wallet?.name} placeholder="e.g. Emergency fund" className="input mt-2" /></label>
    <label className="block text-sm">Category<select name="category" defaultValue={wallet?.category || "Savings"} className="input mt-2">{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
    <label className="block text-sm">Target amount (₦, optional)<input name="targetAmount" type="number" min="0.01" step="0.01" defaultValue={wallet?.target_kobo == null ? "" : koboToNairaInput(wallet.target_kobo)} placeholder="e.g. 500000" className="input mt-2" /></label>
    <label className="block text-sm">Description (optional)<textarea name="description" rows={3} maxLength={240} defaultValue={wallet?.description || ""} className="input mt-2" placeholder="What is this wallet for?" /></label>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    <button disabled={busy} className="btn-primary">{busy ? "Saving…" : wallet ? "Save changes" : "Create wallet"}</button>
  </form>;
}

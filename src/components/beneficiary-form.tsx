"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Bank } from "@/lib/providers/types";

type ResolvedBeneficiaryAccount = {
  accountName: string;
  accountNumberMasked: string;
  bankCode: string;
  bankName: string;
};

export function BeneficiaryForm() {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [resolved, setResolved] = useState<ResolvedBeneficiaryAccount | null>(null);
  const [error, setError] = useState("");
  const [loadingBanks, setLoadingBanks] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    fetch("/api/banks", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load banks.");
        if (active) setBanks(body.data as Bank[]);
      })
      .catch(() => {
        if (active) setError("Could not load bank options. Please refresh and try again.");
      })
      .finally(() => {
        if (active) setLoadingBanks(false);
      });
    return () => { active = false; };
  }, []);

  async function resolveAccount() {
    setError("");
    setResolved(null);
    setResolving(true);
    try {
      const response = await fetch("/api/beneficiaries/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankCode, accountNumber }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not verify this account.");
      setResolved(body as ResolvedBeneficiaryAccount);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not verify this account.");
    } finally {
      setResolving(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!resolved || resolved.bankCode !== bankCode) {
      setError("Verify the bank account before saving this beneficiary.");
      return;
    }
    setSaving(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/beneficiaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          category: form.get("category"),
          bankCode,
          accountNumber,
          narration: form.get("narration"),
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not save beneficiary.");
        return;
      }
      router.push("/beneficiaries");
      router.refresh();
    } catch {
      setError("Could not save beneficiary. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const selectedBank = banks.find((bank) => bank.code === bankCode);
  return <form onSubmit={submit} className="surface max-w-2xl space-y-5 p-6">
    <label className="block text-sm">Beneficiary label<input name="name" required maxLength={100} className="input mt-2" placeholder="How you identify this beneficiary" /></label>
    <label className="block text-sm">Category<select name="category" className="input mt-2">{["Family", "Personal", "Rent", "Utilities", "Education", "Bills", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label>
    <label className="block text-sm">Bank<select value={bankCode} onChange={(event) => { setBankCode(event.target.value); setResolved(null); }} required disabled={loadingBanks || resolving} className="input mt-2">
      <option value="">{loadingBanks ? "Loading banks…" : "Select a bank"}</option>
      {banks.map((bank, index) => (<option key={`${bank.code}-${bank.name}-${index}`} value={bank.code}>
        {bank.name}
      </option>
      ))}
    </select></label>
    <label className="block text-sm">Account number<input value={accountNumber} onChange={(event) => { setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 10)); setResolved(null); }} required inputMode="numeric" pattern="[0-9]{10}" maxLength={10} disabled={resolving} className="input mt-2" /></label>
    <button type="button" onClick={resolveAccount} disabled={resolving || loadingBanks || !bankCode || accountNumber.length !== 10} className="btn-secondary">
      {resolving ? "Verifying…" : "Verify bank account"}
    </button>
    {resolved && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
      <p className="font-semibold text-emerald-800">Verified account</p>
      <p className="mt-2">{resolved.accountName}</p>
      <p className="mt-1 text-xs text-muted">{resolved.bankName} · {resolved.accountNumberMasked}</p>
    </div>}
    <label className="block text-sm">Payment narration (optional)<input name="narration" maxLength={100} className="input mt-2" /></label>
    <p className="rounded-xl bg-sky-50 p-3 text-xs text-sky-800">Account details are verified before they are stored. The full account number is encrypted and masked in the interface.</p>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    <button disabled={saving || !resolved || !selectedBank} className="btn-primary">{saving ? "Saving…" : "Save beneficiary"}</button>
  </form>;
}

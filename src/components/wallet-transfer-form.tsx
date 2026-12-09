"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatNaira, nairaToKobo } from "@/lib/money";

export function WalletTransferForm({
  walletId,
  balanceKobo,
  canMoveFunds,
}: {
  walletId: string;
  balanceKobo: string;
  canMoveFunds: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ amountKobo: number; key: string } | null>(null);
  const router = useRouter();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    let amountKobo: number;
    try {
      amountKobo = nairaToKobo(amount);
      if (amountKobo <= 0 || BigInt(amountKobo) > BigInt(balanceKobo)) {
        setError("Enter an amount greater than zero and no more than the available wallet balance.");
        return;
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Enter a valid amount.");
      return;
    }

    const key = attempt.current?.amountKobo === amountKobo
      ? attempt.current.key
      : crypto.randomUUID();
    attempt.current = { amountKobo, key };
    setBusy(true);
    try {
      const response = await fetch(`/api/wallets/${walletId}/transfer-to-salary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountKobo, idempotencyKey: key }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not move wallet funds.");
        return;
      }
      attempt.current = null;
      setAmount("");
      setOpen(false);
      router.refresh();
    } catch {
      setError("Transfer status could not be confirmed. Retry without changing the amount to safely check the same request.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={!canMoveFunds || BigInt(balanceKobo) <= BigInt(0)} onClick={() => setOpen(true)} className="btn-primary">
      Move Funds to Salary Account
    </button>
    {!canMoveFunds && <p className="mt-2 text-xs text-muted">Complete identity verification before moving funds.</p>}
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="wallet-transfer-title" className="surface w-full max-w-md space-y-4 p-6">
        <h2 id="wallet-transfer-title" className="text-lg font-semibold">Move funds to salary account</h2>
        <p className="text-sm text-muted">Available: {formatNaira(balanceKobo)}</p>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm">Amount (₦)
            <input value={amount} onChange={(event) => setAmount(event.target.value)} type="number" min="0.01" step="0.01" required className="input mt-2" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => { setOpen(false); setError(""); }} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary">{busy ? "Moving…" : "Confirm transfer"}</button>
          </div>
        </form>
      </section>
    </div>}
  </>;
}

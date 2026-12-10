"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function WalletStatusControl({ walletId, status }: { walletId: string; status: "active" | "archived" }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const nextStatus = status === "active" ? "archived" : "active";

  async function changeStatus() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/wallets/${walletId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not update wallet status.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not update wallet status. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-2">
    <button type="button" disabled={busy} onClick={changeStatus} className="btn-secondary">
      {busy ? "Saving…" : status === "active" ? "Archive wallet" : "Reactivate wallet"}
    </button>
    {error && <p role="alert" className="max-w-xs text-sm text-rose-700">{error}</p>}
  </div>;
}

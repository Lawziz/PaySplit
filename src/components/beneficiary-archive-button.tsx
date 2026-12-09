"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function BeneficiaryArchiveButton({ beneficiaryId }: { beneficiaryId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function archive() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/beneficiaries/${beneficiaryId}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not archive beneficiary.");
        return;
      }
      router.push("/beneficiaries");
      router.refresh();
    } catch {
      setError("Could not archive beneficiary. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-2">
    <button type="button" disabled={busy} onClick={archive} className="btn-secondary">{busy ? "Archiving…" : "Archive beneficiary"}</button>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
  </div>;
}

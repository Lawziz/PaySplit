"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatNaira } from "@/lib/money";

type PreviewAllocation = {
  ruleId: string;
  requestedKobo: number;
  availableKobo: number;
  allocatedKobo: number;
  status: "allocated" | "skipped";
  reason?: string;
};

type PreviewResponse = {
  availableKobo: number;
  preview: {
    originalSalaryKobo: number;
    totalAllocatedKobo: number;
    remainingKobo: number;
    status: string;
    allocations: PreviewAllocation[];
  };
};

export function SplitRunNow() {
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [result, setResult] = useState<{ status: string; totalAllocatedKobo: number; remainingKobo: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attemptKey = useRef<string | null>(null);
  const router = useRouter();

  async function loadPreview() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/splits/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun: true }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not preview split.");
      setPreview(body as PreviewResponse);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not preview split.");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function execute() {
    setBusy(true);
    setError("");
    attemptKey.current ||= crypto.randomUUID();
    try {
      const response = await fetch("/api/splits/run", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": attemptKey.current },
        body: JSON.stringify({ dryRun: false }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not run split.");
      setResult(body);
      attemptKey.current = null;
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not run split.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="surface space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-semibold">Run Now</h2><p className="mt-1 text-sm text-muted">Preview active rules against your unallocated salary balance before confirming a manual run.</p></div>
      <button type="button" disabled={busy} onClick={loadPreview} className="btn-secondary">{busy && !preview ? "Loading…" : "Preview split"}</button>
    </div>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {preview && <div className="space-y-3 rounded-xl border border-line p-4">
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <p>Available: <strong>{formatNaira(preview.availableKobo)}</strong></p>
        <p>Requested allocations: <strong>{formatNaira(preview.preview.totalAllocatedKobo)}</strong></p>
        <p>Remaining: <strong>{formatNaira(preview.preview.remainingKobo)}</strong></p>
      </div>
      {preview.preview.allocations.length > 0 ? <div className="divide-y divide-line">
        {preview.preview.allocations.map((allocation) => <div key={allocation.ruleId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
          <span>{allocation.status === "allocated" ? "Will allocate" : "Will skip"} · requested {formatNaira(allocation.requestedKobo)} · available {formatNaira(allocation.availableKobo)}</span>
          <span className={allocation.status === "allocated" ? "text-emerald-300" : "text-amber-200"}>{allocation.status}</span>
        </div>)}
      </div> : <p className="text-sm text-muted">No active rules to run.</p>}
      <button type="button" disabled={busy || preview.availableKobo <= 0 || preview.preview.allocations.length === 0} onClick={execute} className="btn-primary">
        {busy ? "Executing…" : "Confirm Run Now"}
      </button>
    </div>}
    {result && <p className="rounded-xl bg-emerald-400/10 p-3 text-sm text-emerald-200">Manual split {result.status.replaceAll("_", " ")}. Allocated {formatNaira(result.totalAllocatedKobo)}; remaining {formatNaira(result.remainingKobo)}.</p>}
  </section>;
}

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

function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `manual-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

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
    attemptKey.current ||= generateIdempotencyKey();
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

  return (
    <section className="surface space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Run Now</h2>
          <p className="mt-1 text-sm text-muted">
            Preview active rules against your unallocated salary balance before confirming a manual run.
          </p>
        </div>
        <button type="button" disabled={busy} onClick={loadPreview} className="btn-secondary">
          {busy && !preview ? "Loading…" : "Preview split"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {preview && (
        <div className="space-y-3 rounded-xl border border-line p-4">
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <p>
              Available: <strong>{formatNaira(preview.availableKobo)}</strong>
            </p>
            <p>
              Requested allocations: <strong>{formatNaira(preview.preview.totalAllocatedKobo)}</strong>
            </p>
            <p>
              Remaining: <strong>{formatNaira(preview.preview.remainingKobo)}</strong>
            </p>
          </div>
          {preview.preview.allocations.length > 0 ? (
            <div className="divide-y divide-line">
              {preview.preview.allocations.map((allocation) => (
                <div key={allocation.ruleId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span>
                    {allocation.status === "allocated" ? "Will allocate" : "Will skip"} · requested{" "}
                    {formatNaira(allocation.requestedKobo)} · available {formatNaira(allocation.availableKobo)}
                  </span>
                  <span className={allocation.status === "allocated" ? "text-emerald-700" : "text-amber-800"}>
                    {allocation.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No active rules to run.</p>
          )}
          <button
            type="button"
            disabled={busy || preview.availableKobo <= 0 || preview.preview.allocations.length === 0}
            onClick={execute}
            className="btn-primary"
          >
            {busy ? "Executing…" : "Confirm Run Now"}
          </button>
        </div>
      )}
      {result && (
        <p
          className={`rounded-xl p-3 text-sm ${
            result.status === "pending" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"
          }`}
        >
          {result.status === "pending"
            ? `Split submitted (${formatNaira(result.totalAllocatedKobo)} reserved; ${formatNaira(result.remainingKobo)} remaining). Outbound beneficiary transfer is awaiting provider confirmation—you will receive a notification once it settles.`
            : `Manual split ${result.status.replaceAll("_", " ")}. Allocated ${formatNaira(result.totalAllocatedKobo)}; remaining ${formatNaira(result.remainingKobo)}.`}
        </p>
      )}
    </section>
  );
}
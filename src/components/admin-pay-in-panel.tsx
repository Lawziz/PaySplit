"use client";

import { useState } from "react";
import { formatNaira, nairaToKobo } from "@/lib/money";
import type { AdminUserSummary } from "@/lib/admin/data";

type SplitItem = {
  id: string;
  destination_type: "wallet" | "beneficiary";
  destination_id: string;
  requested_kobo: number;
  available_kobo: number;
  allocated_kobo: number;
  status: string;
  reason: string | null;
};

type PayInResult = {
  payment: { id: string; reference: string; amountKobo: number; duplicate: boolean };
  splitError?: string;
  splitExecution: {
    executionId: string;
    status: string;
    originalSalaryKobo: number;
    totalAllocatedKobo: number;
    remainingKobo: number;
    items: SplitItem[];
  } | null;
};

export function AdminPayInPanel({
  users,
  targetUser,
}: {
  users: AdminUserSummary[];
  targetUser?: AdminUserSummary;
}) {
  const [targetUserId, setTargetUserId] = useState(targetUser?.id || "");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [triggerAutoSplit, setTriggerAutoSplit] = useState(true);
  const [result, setResult] = useState<PayInResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const amountKobo = nairaToKobo(amount);
      const response = await fetch("/api/admin/pay-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId,
          amountKobo,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
          triggerAutoSplit,
        }),
      });
      const body = await response.json() as PayInResult & { error?: string };
      if (!response.ok) {
        if (body.payment) setResult(body);
        throw new Error(body.error || "The test salary pay-in could not be recorded.");
      }
      setResult(body);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The test salary pay-in could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="surface p-5 sm:p-6">
    <h2 className="text-lg font-semibold">Trigger Test Salary Pay-In</h2>
    <p className="mt-1 text-sm text-muted">Sandbox-only simulator. It records a confirmed test pay-in and can run the user’s active split rules.</p>
    <form onSubmit={(event) => void submit(event)} className="mt-5 grid gap-4 sm:grid-cols-2">
      {!targetUser && <label className="block text-sm font-medium">
        Target user
        <select required value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)} className="input mt-2 w-full" disabled={users.length === 0}>
          <option value="">Select an approved user with an active salary account</option>
          {users.map((user) => <option key={user.id} value={user.id}>{user.firstName} {user.lastName} — {user.email}</option>)}
        </select>
      </label>}
      {targetUser && <div className="text-sm"><div className="font-medium">Target user</div><div className="mt-2 text-muted">{targetUser.firstName} {targetUser.lastName} · {targetUser.email}</div></div>}
      <label className="block text-sm font-medium">
        Amount (NGN)
        <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} className="input mt-2 w-full" placeholder="125000.00" />
      </label>
      <label className="block text-sm font-medium">
        Custom reference (optional)
        <input value={reference} onChange={(event) => setReference(event.target.value)} className="input mt-2 w-full" maxLength={120} placeholder="Generated if blank" />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={triggerAutoSplit} onChange={(event) => setTriggerAutoSplit(event.target.checked)} className="h-4 w-4 accent-sky-600" />
        Trigger active split rules immediately
      </label>
      <button type="submit" disabled={busy || !targetUserId} className="button-primary sm:col-span-2">
        {busy ? "Recording test pay-in…" : "Record test pay-in"}
      </button>
    </form>
    {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {result && <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
      <p className="font-semibold">{result.payment.duplicate ? "Existing test pay-in confirmed" : "Test salary pay-in recorded"} · {formatNaira(result.payment.amountKobo)}</p>
      <p className="mt-1 break-all text-xs">Reference: {result.payment.reference}</p>
      {result.splitError ? <p className="mt-2">The pay-in was recorded, but automatic split execution needs a retry.</p> : result.splitExecution ? <>
        <p className="mt-3">Split status: <strong>{result.splitExecution.status.replaceAll("_", " ")}</strong>. Allocated {formatNaira(result.splitExecution.totalAllocatedKobo)}; remaining {formatNaira(result.splitExecution.remainingKobo)}.</p>
        {result.splitExecution.items.length > 0 && <ul className="mt-3 space-y-2 border-t border-emerald-200 pt-3">
          {result.splitExecution.items.map((item) => <li key={item.id}>
            <div className="font-medium">{item.destination_type === "wallet" ? "Wallet" : "Beneficiary"} · {item.status}</div>
            <div className="text-xs">Requested {formatNaira(item.requested_kobo)} · Available {formatNaira(item.available_kobo)} · Allocated {formatNaira(item.allocated_kobo)}</div>
            {item.reason && <div className="text-xs">{item.reason}</div>}
          </li>)}
        </ul>}
      </> : <p className="mt-2">Automatic split execution was disabled for this test.</p>}
    </div>}
  </section>;
}

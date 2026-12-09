"use client";

import { useState } from "react";

type Props = {
  account: {
    account_name: string | null;
    account_number: string | null;
    bank_name: string | null;
    status: string;
    provider: string;
  } | null;
  expectedSalaryDay: number | null;
};

export function SalaryAccountControls({ account, expectedSalaryDay }: Props) {
  const [day, setDay] = useState(expectedSalaryDay?.toString() || "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const accountDetails = account?.account_number
    ? `${account.bank_name || "Bank"}\n${account.account_name || ""}\n${account.account_number}`
    : "";

  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(accountDetails);
      setMessage("Salary account details copied.");
      setError("");
    } catch {
      setError("We could not copy the account details. Check your browser clipboard permissions.");
      setMessage("");
    }
  }

  async function shareDetails() {
    if (!navigator.share) {
      await copyDetails();
      return;
    }
    try {
      await navigator.share({ title: "PaySplit salary account", text: accountDetails });
      setMessage("Salary account details shared.");
      setError("");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError("We could not share the account details.");
      setMessage("");
    }
  }

  async function saveExpectedDay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/salary-account/expected-date", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedSalaryDay: Number(day) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "We could not save your expected salary day.");
      setDay(String(body.expected_salary_day));
      setMessage(`Expected salary day saved. Next expected date: ${body.next_expected_date}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not save your expected salary day.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-6 space-y-6">
    {account?.account_number && <div className="flex flex-wrap gap-3">
      <button type="button" onClick={copyDetails} className="btn-secondary">Copy account details</button>
      <button type="button" onClick={shareDetails} className="btn-secondary">Share account details</button>
    </div>}
    <form onSubmit={saveExpectedDay} className="border-t border-line pt-5">
      <label className="block text-sm font-medium">Expected salary day (1–31)
        <div className="mt-2 flex gap-3">
          <input type="number" min="1" max="31" required value={day} onChange={(event) => setDay(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-slate-900 dark:bg-slate-900 dark:text-slate-100" placeholder="e.g. 25" />
          <button type="submit" disabled={busy || !day} className="btn-primary shrink-0">{busy ? "Saving…" : "Save day"}</button>
        </div>
      </label>
      <p className="mt-2 text-xs text-muted">If your chosen day does not exist in a month, we use that month’s final calendar day.</p>
    </form>
    {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-400">{message}</p>}
  </div>;
}

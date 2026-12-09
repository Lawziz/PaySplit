"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function RuleLifecycleControls({ ruleId, status }: { ruleId: string; status: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const nextStatus = status === "active" ? "paused" : "active";

  async function updateStatus() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/split-rules/${ruleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not update split rule.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not update split rule. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!window.confirm("Archive this split rule? Its execution history will be preserved.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/split-rules/${ruleId}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || "Could not archive split rule.");
        return;
      }
      router.push("/rules");
      router.refresh();
    } catch {
      setError("Could not archive split rule. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-2">
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={busy} onClick={updateStatus} className="btn-secondary">
        {busy ? "Saving…" : status === "active" ? "Pause rule" : status === "paused" ? "Resume rule" : "Activate rule"}
      </button>
      <button type="button" disabled={busy} onClick={archive} className="btn-secondary">Delete rule</button>
    </div>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
  </div>;
}

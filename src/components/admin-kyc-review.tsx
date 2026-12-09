"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface AdminKycReviewProps {
  userId: string;
  verificationId: string;
  overallStatus: string;
  identityStatus: string;
  faceStatus: string;
  livenessStatus: string;
}

export function AdminKycReview({
  userId,
  verificationId,
  overallStatus,
  identityStatus,
  faceStatus,
  livenessStatus,
}: AdminKycReviewProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const canApprove = identityStatus === "verified" && faceStatus === "verified" && livenessStatus === "verified";

  async function review(decision: "approved" | "rejected") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/kyc-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verificationId, decision }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; status?: string; salaryAccountStatus?: string };
      if (!response.ok) throw new Error(body.error || "Could not save the sandbox review.");
      setMessage(decision === "approved"
        ? `Approved. Salary account: ${body.salaryAccountStatus || "provisioned"}.`
        : "Verification rejected.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the sandbox review.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-2 flex flex-wrap items-center gap-2">
    <span className="basis-full text-xs font-medium text-muted">Sandbox Review</span>
    <button
      type="button"
      className="button-secondary px-3 py-1.5 text-xs"
      disabled={busy || !canApprove}
      onClick={() => void review("approved")}
      title={!canApprove ? "Both identity and face/liveness checks must be verified before approval." : undefined}
    >
      {busy ? "Saving…" : overallStatus === "approved" ? "Retry approval / provisioning" : "Approve"}
    </button>
    <button
      type="button"
      className="button-secondary border-rose-400/40 px-3 py-1.5 text-xs text-rose-200"
      disabled={busy}
      onClick={() => void review("rejected")}
    >
      Reject
    </button>
    {message && <span role="status" className="basis-full text-xs text-muted">{message}</span>}
  </div>;
}

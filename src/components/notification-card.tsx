"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type NotificationCardProps = {
  notification: {
    id: string;
    title: string;
    body: string;
    event_key: string;
    created_at: string;
    read_at: string | null;
    metadata: Record<string, unknown> | null;
  };
};

function detailValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function NotificationCard({ notification }: NotificationCardProps) {
  const [readAt, setReadAt] = useState(notification.read_at);
  const [error, setError] = useState("");
  const router = useRouter();

  async function markAsRead() {
    setError("");
    try {
      const response = await fetch(`/api/notifications/${notification.id}`, { method: "PATCH" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : "Could not mark this notification as read.");
        return;
      }
      setReadAt(result.notification.read_at);
      router.refresh();
    } catch {
      setError("Could not reach PaySplit to mark this notification as read. Try again.");
    }
  }

  const details = Object.entries(notification.metadata || {});
  return <article className={`p-5 ${readAt ? "" : "bg-sky-400/[0.04]"}`}>
    <div className="flex items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${readAt ? "bg-slate-600" : "bg-sky-400"}`} />
        <div>
          <h2 className="font-semibold">{notification.title}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{notification.body}</p>
        </div>
      </div>
      <time className="shrink-0 text-xs text-muted">{new Date(notification.created_at).toLocaleString("en-NG")}</time>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-4 pl-5">
      {details.length > 0 && <details className="text-sm">
        <summary className="cursor-pointer text-sky-700">View event details</summary>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          {details.map(([key, value]) => <div key={key} className="rounded-lg bg-slate-50 p-3">
            <dt className="text-xs capitalize text-muted">{key.replaceAll("_", " ")}</dt>
            <dd className="mt-1 break-all text-sm">{detailValue(value)}</dd>
          </div>)}
        </dl>
      </details>}
      {!readAt && <button type="button" onClick={markAsRead} className="text-sm text-sky-700 hover:text-sky-800">Mark as read</button>}
      {readAt && <span className="text-xs text-muted">Read</span>}
      <span className="text-xs text-muted">{notification.event_key}</span>
    </div>
    {error && <p role="alert" className="mt-2 pl-5 text-sm text-rose-700">{error}</p>}
  </article>;
}

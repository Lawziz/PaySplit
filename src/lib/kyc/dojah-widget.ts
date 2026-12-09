export function normalizeDojahWidgetId(value: string | undefined): string {
  const configured = value?.trim();
  if (!configured) return "";

  const query = configured.includes("?")
    ? new URLSearchParams(configured.slice(configured.indexOf("?") + 1).split("#", 1)[0])
    : null;
  const queryId = query?.get("widget_id") || query?.get("id");
  if (queryId?.trim()) return queryId.trim();

  try {
    const url = new URL(configured);
    const segments = url.pathname.split("/").filter(Boolean);
    return decodeURIComponent(segments.at(-1) || "").trim();
  } catch {
    return configured;
  }
}

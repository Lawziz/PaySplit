import type { LucideIcon } from "lucide-react";
export function StatCard({ label, value, note, icon: Icon }: {
  label: string; value: string; note: string; icon: LucideIcon;
}) {
  return <div className="surface bg-gradient-to-b from-sky-50 via-sky-50/50 to-white p-5">
    <div className="flex items-center justify-between"><span className="text-sm text-muted">{label}</span><span className="rounded-xl bg-sky-100 p-2 text-sky-600"><Icon size={18}/></span></div>
    <div className="mt-4 text-2xl font-bold tracking-tight">{value}</div>
    <div className="mt-2 text-xs text-muted">{note}</div>
  </div>;
}
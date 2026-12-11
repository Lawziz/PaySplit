import type { ReactNode } from "react";

const categoryGradients: Record<string, string> = {
  savings: "from-sky-500 via-blue-800 to-slate-950",
  emergency: "from-rose-500 via-red-800 to-slate-950",
  rent: "from-violet-500 via-purple-800 to-slate-950",
  bills: "from-amber-500 via-orange-800 to-slate-950",
  education: "from-indigo-500 via-blue-800 to-slate-950",
  travel: "from-cyan-500 via-teal-800 to-slate-950",
  investment: "from-emerald-500 via-green-800 to-slate-950",
  other: "from-slate-500 via-slate-700 to-slate-950",
};

type VirtualCardProps = {
  children: ReactNode;
  category?: string;
  variant?: "wallet" | "salary";
  className?: string;
};

export function VirtualCard({ children, category, variant = "wallet", className = "" }: VirtualCardProps) {
  const normalizedCategory = category?.trim().toLowerCase().replace(/[\s_-]+/g, "") || "other";
  const gradient = variant === "salary"
    ? "from-emerald-500 via-teal-800 to-slate-950"
    : categoryGradients[normalizedCategory] || categoryGradients.other;

  return (
    <div className={`relative isolate overflow-hidden rounded-3xl border border-white/20 bg-gradient-to-b ${gradient} p-5 text-white shadow-[0_22px_48px_-28px_rgba(15,23,42,0.8)] sm:p-6 ${className}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.2)_0%,transparent_32%,transparent_72%,rgba(0,0,0,0.15)_100%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full border border-white/10 bg-white/10 blur-2xl" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/25 to-transparent" />
      <div className="relative">{children}</div>
    </div>
  );
}

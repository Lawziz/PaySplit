"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, GitBranch, LayoutDashboard, Wallet } from "lucide-react";

const items = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/wallets", label: "Wallet", icon: Wallet },
  { href: "/rules", label: "Split Rules", icon: GitBranch },
];

export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary navigation" className="fixed bottom-2 left-1/2 z-20 grid w-[calc(100%-24px)] max-w-[500px] -translate-x-1/2 grid-cols-4 rounded-full border border-line bg-white/95 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-soft backdrop-blur md:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-full text-xs font-medium transition-colors ${active ? "bg-sky-100 text-sky-900" : "text-slate-700 hover:bg-slate-50"}`}
          >
            <Icon size={20} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

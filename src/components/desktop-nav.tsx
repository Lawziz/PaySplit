"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { preferenceNavigation, primaryNavigation } from "@/lib/navigation";

export function DesktopNav({ unreadCount }: { unreadCount: number }) {
  const pathname = usePathname();

  return (
    <>
      <nav aria-label="Workspace navigation" className="space-y-1">
        {primaryNavigation.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/dashboard"
              ? pathname === href
              : pathname === href || pathname.startsWith(`${href}/`);

          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                active
                  ? "bg-[#06152b]/10 font-semibold text-[#06152] ring-1 ring[#06152b]/15"
                  : "text-slate-700 hover:bg-panel2 hover:text-slate-950"
              }`}
            >
              <Icon
                size={18}
                className={active ? "text-[#06152b]" : "text-slate-500"}
              />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="eyebrow mb-3 mt-8 px-3">Preferences</div>
      <nav aria-label="Preferences navigation" className="space-y-1">
        {preferenceNavigation.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);

          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                active
                  ? "bg-sky-50 font-semibold text-sky-900"
                  : "text-slate-700 hover:bg-panel2 hover:text-slate-950"
              }`}
            >
              <Icon
                size={18}
                className={active ? "text-[#06152b]" : "text-slate-500"}
              />
              <span>{label}</span>
              {href === "/notifications" && unreadCount > 0 && (
                <span className="ml-auto rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold leading-4 text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </>
  );
}




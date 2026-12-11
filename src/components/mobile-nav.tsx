"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { preferenceNavigation, primaryNavigation } from "@/lib/navigation";

type MobileNavProps = {
  unreadCount: number;
  displayName: string;
  email: string | null;
};

export function MobileNav({ unreadCount, displayName, email }: MobileNavProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Open navigation menu"
        aria-expanded={open}
        aria-controls="mobile-navigation-drawer"
        onClick={() => setOpen(true)}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-slate-700 shadow-sm hover:bg-panel2 md:hidden"
      >
        <Menu size={19} aria-hidden="true" />
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"
          />

          <aside
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="fixed inset-y-0 right-0 z-50 flex w-[min(88vw,320px)] flex-col border-l border-line bg-white p-5 shadow-2xl md:hidden"
          >
            <div className="mb-6 flex items-center justify-between">
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3"
              >
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent font-bold">
                  P
                </span>
                <span className="text-xl font-bold tracking-tight text-slate-950">
                  PaySplit
                </span>
              </Link>

              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-panel2"
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>

            <div className="mb-5 truncate border-b border-line px-2 pb-4">
              <p className="truncate text-sm font-semibold text-slate-900">
                {displayName}
              </p>
              {email && <p className="mt-1 truncate text-xs text-muted">{email}</p>}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="eyebrow mb-2 px-2">Workspace</div>
              <nav aria-label="Workspace navigation" className="space-y-1">
                {primaryNavigation.map(({ href, label, icon: Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                        active
                          ? "bg-sky-50 text-sky-900"
                          : "text-slate-700 hover:bg-panel2"
                      }`}
                    >
                      <Icon
                        size={18}
                        className={active ? "text-sky-700" : "text-slate-500"}
                      />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="eyebrow mb-2 mt-5 px-2">Preferences</div>
              <nav aria-label="Preferences navigation" className="space-y-1">
                {preferenceNavigation.map(({ href, label, icon: Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                        active
                          ? "bg-sky-50 text-sky-900"
                          : "text-slate-700 hover:bg-panel2"
                      }`}
                    >
                      <Icon
                        size={18}
                        className={active ? "text-sky-700" : "text-slate-500"}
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
            </div>

            <form action="/auth/signout" method="post" className="mt-4 border-t border-line pt-4">
              <button
                type="submit"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-slate-700 transition hover:bg-panel2 hover:text-slate-950"
              >
                <LogOut size={18} className="text-slate-500" aria-hidden="true" />
                Sign out
              </button>
            </form>
          </aside>
        </>
      )}
    </>
  );
}
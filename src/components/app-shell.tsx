import Link from "next/link";
import {
  ArrowLeftRight, Bell, CreditCard, LayoutDashboard, LogOut,
  Settings, ShieldCheck, Wallet, Users, GitBranch
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { MobileNav } from "@/components/mobile-nav";

const nav = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/wallets", label: "Wallets", icon: Wallet },
  { href: "/beneficiaries", label: "Beneficiaries", icon: Users },
  { href: "/rules", label: "Split rules", icon: GitBranch },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/salary-account", label: "Salary account", icon: CreditCard }
];

export async function AppShell({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const displayName = [
    user?.user_metadata?.first_name,
    user?.user_metadata?.name,
    user?.user_metadata?.full_name,
    user?.email,
  ].find((value): value is string => typeof value === "string" && value.trim().length > 0);
  const userInitial = displayName?.trim().charAt(0).toUpperCase() || "P";

  return (
    <div className="min-h-screen bg-ink md:flex">
      <aside className="hidden w-[250px] shrink-0 border-r border-line bg-white p-5 md:flex md:flex-col">
        <Link href="/dashboard" className="mb-10 flex items-center gap-3 px-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent font-bold">P</span>
          <span className="text-xl font-bold tracking-tight">PaySplit</span>
        </Link>
        <div className="eyebrow mb-3 px-3">Workspace</div>
        <nav className="space-y-1">
          {nav.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 transition hover:bg-panel2 hover:text-slate-950">
              <Icon size={18} className="text-slate-500" /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-9 eyebrow mb-3 px-3">Preferences</div>
        <Link href="/notifications" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 hover:bg-panel2"><Bell size={18}/> Notifications</Link>
        <Link href="/settings" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 hover:bg-panel2"><Settings size={18}/> Settings</Link>
        <Link href="/admin" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 hover:bg-panel2"><ShieldCheck size={18}/> Admin</Link>
        <div className="mt-auto border-t border-line pt-4">
          <div className="truncate px-3 text-sm font-medium">{user?.user_metadata?.first_name || user?.email || "PaySplit user"}</div>
          <div className="truncate px-3 pt-1 text-xs text-muted">{user?.email}</div>
          <form action="/auth/signout" method="post" className="mt-3">
            <button className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-600 hover:bg-panel2 hover:text-slate-950"><LogOut size={17}/> Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <header className="flex h-[76px] items-center justify-between border-b border-line px-5 md:px-9">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent font-bold md:hidden">P</span>
            <div><div className="text-sm font-semibold">Good day</div><div className="text-xs text-muted">Your money, intentionally organised.</div></div>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/notifications" className="rounded-xl border border-line p-2.5 text-slate-600 hover:bg-panel2"><Bell size={17}/></Link>
            <form action="/auth/signout" method="post" className="md:hidden">
              <button type="submit" aria-label="Sign out" title="Sign out" className="flex h-10 w-10 items-center justify-center rounded-xl border border-line text-slate-700 hover:bg-panel2">
                <LogOut size={17} aria-hidden="true" />
              </button>
            </form>
            <Link href="/settings" aria-label={`Profile settings for ${displayName || "PaySplit user"}`} title="Profile settings" className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-sm font-semibold text-sky-800">{userInitial}</Link>
          </div>
        </header>
        <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-5 md:p-9">{children}</div>
      </main>
      <MobileNav />
    </div>
  );
}
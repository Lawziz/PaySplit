import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { MobileNav } from "@/components/mobile-nav";
import { preferenceNavigation, primaryNavigation } from "@/lib/navigation";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let unreadCount = 0;
  if (user) {
    const { count, error } = await supabase.from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null);
    if (error) throw new Error("Could not load unread notification count.");
    unreadCount = count || 0;
  }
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
          {primaryNavigation.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 transition hover:bg-panel2 hover:text-slate-950">
              <Icon size={18} className="text-slate-500" /> {label}
            </Link>
          ))}
        </nav>
        <div className="mt-9 eyebrow mb-3 px-3">Preferences</div>
        {preferenceNavigation.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 hover:bg-panel2">
            <Icon size={18} className="text-slate-500" /> {label}
            {href === "/notifications" && unreadCount > 0 && <span className="ml-auto rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold leading-4 text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </Link>
        ))}
        <div className="mt-auto border-t border-line pt-4">
          <div className="truncate px-3 text-sm font-medium">{user?.user_metadata?.first_name || user?.email || "PaySplit user"}</div>
          <div className="truncate px-3 pt-1 text-xs text-muted">{user?.email}</div>
          <form action="/auth/signout" method="post" className="mt-4">
            <button type="submit" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-700 transition hover:bg-panel2 hover:text-slate-950">
              <LogOut size={18} className="text-slate-500" aria-hidden="true" />
              Sign out
            </button>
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
            <Link href="/notifications" aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`} className="relative rounded-xl border border-line p-2.5 text-slate-600 hover:bg-panel2">
              <Bell size={17}/>
              {unreadCount > 0 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-rose-600 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-4 text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </Link>
            <Link href="/settings" aria-label={`Profile settings for ${displayName || "PaySplit user"}`} title="Profile settings" className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-sm font-semibold text-sky-800">{userInitial}</Link>
            <MobileNav unreadCount={unreadCount} displayName={displayName || "PaySplit user"} email={user?.email || null} />
          </div>
        </header>
        <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-5 md:p-9">{children}</div>
      </main>
    </div>
  );
}
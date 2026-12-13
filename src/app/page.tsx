import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function ActionButtons({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-row items-center gap-2.5 sm:gap-3 ${className}`}>
      <Link
        href="/login"
        className="inline-flex shrink-0 items-center justify-center rounded-full border border-white/25 bg-slate-950/65 px-4 py-2 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-white/10 sm:px-5 sm:py-2.5 sm:text-sm"
      >
        Login →
      </Link>
      <Link
        href="/signup"
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 sm:px-5 sm:py-2.5 sm:text-sm"
      >
        Get Started →
      </Link>
    </div>
  );
}

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-white text-white">
      {/* Mobile: natural proportions anchored near the bottom without vertical stretch */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-20 h-[72dvh] bg-[url('/images/paysplit-hero-bg.png')] bg-cover bg-bottom bg-no-repeat opacity-95 md:hidden"
      />

      {/* Desktop / tablet: full-bleed background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-[url('/images/paysplit-hero-bg.png')] bg-cover bg-[position:65%_center] bg-no-repeat opacity-70 md:block"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/30 via-[#0f294a]/70 to-[#06152b]/95  md:from-white/20 md:via-[#0f294a]/70 md:to-[#06152b]/95"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#06152b]/85 via-transparent to-[#06152b]/95"
      />

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col justify-between px-5 pb-12 pt-6 sm:px-6 sm:pb-14 sm:pt-8">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight sm:gap-3">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent"
            >
              <Image
                src="/paysplit-logo.png"
                alt=""
                width={24}
                height={24}
                className="h-[68%] w-[68%] object-contain"
              />
            </span>
            <span>PaySplit</span>
          </Link>

          {/* Top-right navigation links (visible on mobile + desktop) & desktop CTAs */}
          <div className="flex items-center gap-4 sm:gap-6">
            <nav aria-label="Primary" className="flex items-center gap-4 text-xs font-medium text-slate-200 sm:gap-6 sm:text-sm">
              <Link href="/about" className="transition hover:text-sky-300">
                About
              </Link>
              <Link href="/contact" className="transition hover:text-sky-300">
                Contact
              </Link>
            </nav>

            <ActionButtons className="hidden md:flex" />
          </div>
        </header>

        <section className="my-auto py-12 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-sky-300 sm:text-sm">
              Payday budgeting on autopilot.
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl md:text-6xl">
              Your Money. Your Priorities. Your Rules.
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-lg">
              Route incoming pay into goal wallets and beneficiaries with priority split rules.
            </p>

            {/* Mobile CTA below hero section (compact padding so both buttons fit cleanly on narrow screens) */}
            <ActionButtons className="mt-7 md:hidden" />
          </div>
        </section>

        <footer className="text-xs leading-relaxed text-slate-300">
          Secure &amp; Reliable · Automated &amp; Efficient · Greater Financial Clarity
        </footer>
      </div>
    </main>
  );
}
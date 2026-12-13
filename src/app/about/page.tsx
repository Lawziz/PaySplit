import Link from "next/link";
import Image from "next/image";

const PILLARS = [
  {
    title: "Dedicated Salary Collection Account",
    description:
      "Every verified user receives a dedicated virtual collection account to share with their employer or payroll team—keeping salary inflows separate and easy to track.",
  },
  {
    title: "Priority-Ordered Split Rules",
    description:
      "Configure fixed-amount or percentage rules from Priority 1 to 10. Percentage rules calculate from your confirmed salary base, and any unallocated remainder stays safely in your salary account.",
  },
  {
    title: "Purpose-Based Wallets & Beneficiaries",
    description:
      "Organise goals into dedicated Wallets (Savings, Emergency, Rent, Bills, Education, Travel, Investment) with optional progress targets, and save external Beneficiaries for recurring commitments.",
  },
  {
    title: "Double-Entry Ledger & Auditability",
    description:
      "Every salary receipt, internal Wallet allocation, and external transfer is backed by a double-entry ledger, idempotency protection, downloadable receipts, and CSV/PDF statements.",
  },
];

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Verify & Get Your Salary Account",
    detail:
      "Create your account, verify your email, complete regional KYC (BVN or NIN in Nigeria, plus liveness checks where required), and receive your dedicated virtual salary account.",
  },
  {
    step: "02",
    title: "Set Destinations & Priority Rules",
    detail:
      "Create goal Wallets and save Beneficiaries, then assign one clear fixed-amount or percentage split rule per destination in the exact priority order you choose.",
  },
  {
    step: "03",
    title: "Automate Payday & Track Every Naira",
    detail:
      "Once your employer's payment is confirmed, PaySplit executes your active rules automatically—or whenever you trigger Run Now—with full receipts and execution breakdowns.",
  },
];

export default function AboutPage() {
  return (
    <main className="min-h-dvh bg-[#fafaf8] text-slate-900">
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:px-6 sm:pt-8">
        {/* Top Navigation */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-6">
          <Link
            href="/"
            className="flex items-center gap-3 text-lg font-bold tracking-tight text-slate-900"
          >
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-sky-600 shadow-sm"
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

          <nav className="flex items-center gap-5 text-sm text-slate-600">
            <Link href="/" className="transition hover:text-slate-900">
              Home
            </Link>
            <Link href="/about" className="font-semibold text-sky-700">
              About
            </Link>
            <Link href="/contact" className="transition hover:text-slate-900">
              Contact
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-[#06152b] px-4 py-2 font-semibold text-white shadow-sm transition hover:bg-[#0d274d]"
            >
              Get Started →
            </Link>
          </nav>
        </header>

        {/* Hero / Mission */}
        <section className="py-12 sm:py-16">
          <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-800">
            About PaySplit
          </span>
          <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">
            Payday budgeting on autopilot for clarity, control, and trust.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
            PaySplit helps salaried users automatically distribute confirmed salary payments into 
            purpose-based Wallets and external Beneficiaries, using rules they configure so every pay cycle
            is intentional, traceable, and transparent.
          </p>
        </section>

        {/* Core Capabilities */}
        <section className="py-4">
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            How PaySplit Organises Your Salary
          </h2>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            {PILLARS.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-100/75 via-sky-50/80 to-blue-50/50 p-6 shadow-sm transition hover:border-sky-300 hover:shadow-md"
              >
                <h3 className="text-lg font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* End-to-End Flow */}
        <section className="mt-10 rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-100/70 via-sky-50/75 to-blue-50/50 p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            From Payday to Clarity
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="space-y-2.5">
                <span className="inline-block rounded-full border border-sky-300/80 bg-white/80 px-3 py-1 text-xs font-semibold text-sky-800">
                  Step {item.step}
                </span>
                <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                <p className="text-sm leading-relaxed text-slate-600">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Security & Reliability Callout */}
        <section className="mt-10 flex flex-col items-start justify-between gap-6 rounded-2xl border border-sky-200/80 bg-gradient-to-r from-sky-100/80 via-sky-50/75 to-blue-50/60 p-6 shadow-sm sm:flex-row sm:items-center sm:p-8">
          <div className="max-w-xl">
            <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
              Built with strict financial safeguards
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Restricted financial actions unlock only after mandatory KYC approval. Insufficient
              funds never cause partial guesswork—rules that cannot be fully funded are skipped
              and logged clearly while remaining funds stay safely in your salary account.
            </p>
          </div>
          <div className="flex shrink-0 flex-row gap-3">
            <Link
              href="/signup"
              className="rounded-full bg-[#06152b] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0d274d]"
            >
              Create Account →
            </Link>
            <Link
              href="/contact"
              className="rounded-full border border-sky-300/80 bg-white/85 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-white"
            >
              Contact Us
            </Link>
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-14 flex flex-col justify-between gap-4 border-t border-slate-200/80 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>Secure &amp; Reliable · Automated &amp; Efficient · Greater Financial Clarity</p>
          <div className="flex gap-5">
            <Link href="/" className="transition hover:text-slate-900">
              Home
            </Link>
            <Link href="/about" className="transition hover:text-slate-900">
              About
            </Link>
            <Link href="/contact" className="transition hover:text-slate-900">
              Contact
            </Link>
            <Link href="/login" className="transition hover:text-slate-900">
              Login
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";

const SUPPORT_TOPICS = [
  "Onboarding & Identity Verification (BVN / NIN / Liveness)",
  "Dedicated Salary Collection Account",
  "Split Rules & Execution Status",
  "Beneficiary Transfers, Receipts & Statements",
  "Partnerships & General Inquiry",
];

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]);
  const [reference, setReference] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
  }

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
            <Link href="/about" className="transition hover:text-slate-900">
              About
            </Link>
            <Link href="/contact" className="font-semibold text-sky-700">
              Contact
            </Link>
            <Link
              href="/login"
              className="rounded-full border border-slate-300 bg-white px-4 py-2 font-medium text-slate-800 shadow-sm transition hover:bg-slate-100"
            >
              Login →
            </Link>
          </nav>
        </header>

        {/* Main Content Grid */}
        <div className="mt-12 grid gap-10 lg:grid-cols-5">
          {/* Left Column: Support Guidance */}
          <section className="space-y-6 lg:col-span-2">
            <div>
              <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-800">
                Contact &amp; Support
              </span>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
                We’re here to help with your salary splits.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                Need help completing KYC verification, checking a salary pay-in, reviewing a split
                execution, or reconciling a transfer receipt? Reach out and our team will assist
                you.
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-100/75 via-sky-50/80 to-blue-50/50 p-5 text-sm shadow-sm">
              <div>
                <p className="font-semibold text-slate-900">Customer Support</p>
                <p className="mt-1 text-slate-600">support@paysplit.ng</p>
              </div>
              <div className="border-t border-sky-200/60 pt-4">
                <p className="font-semibold text-slate-900">Operating Region</p>
                <p className="mt-1 text-slate-600">Lagos, Nigeria (Launch Market)</p>
              </div>
              <div className="border-t border-sky-200/60 pt-4">
                <p className="font-semibold text-slate-900">Security Reminder</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Never share your password, BVN, NIN, or one-time verification codes in a support
                  message. Include only your transaction or split reference if applicable.
                </p>
              </div>
            </div>
          </section>

          {/* Right Column: Contact Form */}
          <section className="lg:col-span-3">
            <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-100/70 via-sky-50/75 to-blue-50/50 p-6 shadow-sm sm:p-8">
              {submitted ? (
                <div className="space-y-4 py-6">
                  <span className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    Message Received
                  </span>
                  <h2 className="text-2xl font-bold text-slate-900">
                    Thanks, {name || "there"}—we’ve got your request.
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600">
                    We’ve logged your inquiry under{" "}
                    <span className="font-medium text-slate-900">{topic}</span> and will follow up
                    at <span className="font-medium text-slate-900">{email}</span>.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setMessage("");
                        setReference("");
                      }}
                      className="rounded-full border border-sky-300/80 bg-white/85 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-white"
                    >
                      Send Another Message
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="name" className="block text-xs font-medium text-slate-700">
                        Full Name *
                      </label>
                      <input
                        id="name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Adaeze Okafor"
                        className="mt-1.5 w-full rounded-xl border border-sky-200/90 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                      />
                    </div>

                    <div>
                      <label htmlFor="email" className="block text-xs font-medium text-slate-700">
                        Email Address *
                      </label>
                      <input
                        id="email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1.5 w-full rounded-xl border border-sky-200/90 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                      />
                    </div>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="topic" className="block text-xs font-medium text-slate-700">
                        Topic *
                      </label>
                      <select
                        id="topic"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-sky-200/90 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                      >
                        {SUPPORT_TOPICS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="reference"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Transaction / Split Reference (Optional)
                      </label>
                      <input
                        id="reference"
                        type="text"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="e.g. SPL-2026-00142"
                        className="mt-1.5 w-full rounded-xl border border-sky-200/90 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="message" className="block text-xs font-medium text-slate-700">
                      How can we help? *
                    </label>
                    <textarea
                      id="message"
                      rows={5}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe your question or issue..."
                      className="mt-1.5 w-full rounded-xl border border-sky-200/90 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center justify-center rounded-full bg-[#06152b] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0d274d]"
                  >
                    Send Message →
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <footer className="mt-16 flex flex-col justify-between gap-4 border-t border-slate-200/80 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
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
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  Search,
  Tag,
  WalletCards,
  X,
} from "lucide-react";
import { formatNaira } from "@/lib/money";
import {
  formatTransactionDate,
  formatTransactionStatus,
  getTransactionStatusTone,
} from "@/lib/ledger-display";
import type { LedgerDirection } from "@/lib/domain/ledger";

export type TransactionTableRow = {
  id: string;
  reference: string;
  rawReference: string;
  destination: string;
  destinationKind: "wallet" | "beneficiary" | "salary" | "other";
  category: string;
  createdAt: string;
  status: string;
  amountKobo: string;
  direction: LedgerDirection | null;
  type: string;
  description: string | null;
  provider: string | null;
  providerReference: string | null;
};

type FlowTab = {
  key: "all" | "in" | "out";
  label: string;
  href: string;
};

type FilterOption = {
  value: string;
  label: string;
};

type PageLink = {
  page: number;
  href: string;
};

type TransactionsTableProps = {
  rows: TransactionTableRow[];
  flow: "all" | "in" | "out";
  flowTabs: FlowTab[];
  search: string;
  type: string;
  status: string;
  destination: string;
  from: string;
  to: string;
  typeOptions: FilterOption[];
  statusOptions: FilterOption[];
  destinationOptions: FilterOption[];
  count: number;
  page: number;
  pageCount: number;
  pageLinks: PageLink[];
  previousHref: string | null;
  nextHref: string | null;
  csvHref: string;
  pdfHref: string;
};

function statusClasses(status: string): string {
  const tone = getTransactionStatusTone(status);
  if (tone === "success") return "bg-emerald-50 text-emerald-700 ring-emerald-600/15";
  if (tone === "declined") return "bg-rose-50 text-rose-700 ring-rose-600/15";
  return "bg-slate-100 text-slate-700 ring-slate-500/10";
}

function destinationIcon(kind: TransactionTableRow["destinationKind"]) {
  if (kind === "wallet") return <WalletCards size={16} aria-hidden="true" />;
  if (kind === "beneficiary") return <ArrowUpRight size={16} aria-hidden="true" />;
  if (kind === "salary") return <Building2 size={16} aria-hidden="true" />;
  return <ArrowDownLeft size={16} aria-hidden="true" />;
}

function destinationIconClasses(kind: TransactionTableRow["destinationKind"]) {
  if (kind === "wallet") return "bg-sky-50 text-sky-600";
  if (kind === "beneficiary") return "bg-rose-50 text-rose-600";
  if (kind === "salary") return "bg-emerald-50 text-emerald-600";
  return "bg-slate-100 text-slate-600";
}

export function TransactionsTable(props: TransactionsTableProps) {
  const [selected, setSelected] = useState<TransactionTableRow | null>(null);

  useEffect(() => {
    if (!selected) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selected]);

  const firstEntry = props.count === 0 ? 0 : (props.page - 1) * 10 + 1;
  const lastEntry = Math.min(props.page * 10, props.count);
  const emptyFilters = !props.type && !props.status && !props.destination && !props.from && !props.to;

  return (
    <>
      <section className="surface overflow-hidden rounded-3xl p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Transaction &amp; Splits History</h2>
          <a href={props.pdfHref} className="text-sm font-medium text-sky-700 hover:text-sky-900">Download PDF</a>
        </div>

        <form method="get" action="/transactions">
          <input type="hidden" name="flow" value={props.flow} />
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <label htmlFor="transaction-reference-search" className="sr-only">Search transactions by reference</label>
              <input
                type="search"
                id="transaction-reference-search"
                name="reference"
                defaultValue={props.search}
                maxLength={100}
                placeholder="Search"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
              />
              <button type="submit" aria-label="Search transactions" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                <Search size={17} aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Transaction flow" className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              {props.flowTabs.map((tab) => (
                <Link
                  key={tab.key}
                  href={tab.href}
                  aria-current={props.flow === tab.key ? "page" : undefined}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    props.flow === tab.key
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </Link>
              ))}
            </nav>
          </div>

          <details className="group border-b border-slate-100 pb-3">
            <summary className="w-fit cursor-pointer list-none text-xs font-medium text-slate-500 hover:text-slate-800">
              <span className="group-open:hidden">More filters</span>
              <span className="hidden group-open:inline">Hide filters</span>
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <label className="text-xs font-medium text-slate-500">
                Type
                <select name="type" defaultValue={props.type} className="input mt-1 !min-h-0 !py-2 text-sm">
                  <option value="">All types</option>
                  {props.typeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-500">
                Status
                <select name="status" defaultValue={props.status} className="input mt-1 !min-h-0 !py-2 text-sm">
                  <option value="">All statuses</option>
                  {props.statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-500">
                Destination
                <select name="destination" defaultValue={props.destination} className="input mt-1 !min-h-0 !py-2 text-sm">
                  <option value="">All destinations</option>
                  {props.destinationOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-500">
                From
                <input type="date" name="from" defaultValue={props.from} className="input mt-1 !min-h-0 !py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-500">
                To
                <input type="date" name="to" defaultValue={props.to} className="input mt-1 !min-h-0 !py-2 text-sm" />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="submit" className="btn-primary !min-h-0 !px-4 !py-2 text-sm">Apply filters</button>
              {!emptyFilters && <Link href="/transactions" className="btn-secondary !min-h-0 !px-4 !py-2 text-sm">Clear filters</Link>}
              <a href={props.csvHref} className="ml-auto text-sm font-medium text-sky-700 hover:text-sky-900">Download CSV</a>
              <a href={props.pdfHref} className="text-sm font-medium text-sky-700 hover:text-sky-900">Download PDF</a>
            </div>
          </details>
        </form>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full min-w-[960px] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[24%]" />
              <col className="w-[15%]" />
              <col className="w-[19%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-10" />
            </colgroup>
            <thead className="bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">Reference</th>
                <th scope="col" className="px-3 py-3">Destination</th>
                <th scope="col" className="px-3 py-3">Category</th>
                <th scope="col" className="px-3 py-3">Date</th>
                <th scope="col" className="px-3 py-3">Status</th>
                <th scope="col" className="px-3 py-3 text-right">Amount</th>
                <th scope="col"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {props.rows.map((row) => {
                const amountClass = row.direction === "credit"
                  ? "text-emerald-600"
                  : row.direction === "debit"
                    ? "text-rose-600"
                    : "text-slate-800";
                const signedAmount = row.direction === "credit"
                  ? `+${formatNaira(row.amountKobo)}`
                  : row.direction === "debit"
                    ? `-${formatNaira(row.amountKobo)}`
                    : formatNaira(row.amountKobo);
                const openDetails = () => setSelected(row);
                return (
                  <tr key={row.id} className="group transition-colors hover:bg-slate-50/80">
                    <td className="p-0">
                      <button type="button" onClick={openDetails} title={row.rawReference} className="w-full truncate px-4 py-4 text-left text-xs font-medium text-slate-700 hover:text-sky-700">
                        {row.reference}
                      </button>
                    </td>
                    <td className="p-0">
                      <button type="button" onClick={openDetails} className="flex w-full min-w-0 items-center gap-2.5 px-3 py-4 text-left">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${destinationIconClasses(row.destinationKind)}`}>
                          {destinationIcon(row.destinationKind)}
                        </span>
                        <span className="truncate font-medium text-slate-800">{row.destination}</span>
                      </button>
                    </td>
                    <td className="p-0">
                      <button type="button" onClick={openDetails} className="flex w-full px-3 py-4 text-left">
                        <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
                          <Tag size={12} aria-hidden="true" className="shrink-0 text-slate-400" />
                          <span className="truncate">{row.category}</span>
                        </span>
                      </button>
                    </td>
                    <td className="p-0">
                      <button type="button" onClick={openDetails} className="w-full whitespace-nowrap px-3 py-4 text-left text-xs text-slate-600">
                        {formatTransactionDate(row.createdAt)}
                      </button>
                    </td>
                    <td className="p-0">
                      <button type="button" onClick={openDetails} className="w-full px-3 py-4 text-left">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${statusClasses(row.status)}`}>
                          {formatTransactionStatus(row.status)}
                        </span>
                      </button>
                    </td>
                    <td className="p-0">
                      <button type="button" onClick={openDetails} className={`w-full whitespace-nowrap px-3 py-4 text-right text-xs font-semibold tabular-nums ${amountClass}`}>
                        {signedAmount}
                      </button>
                    </td>
                    <td className="p-0">
                      <button type="button" onClick={openDetails} aria-label={`View transaction details for ${row.reference}`} className="flex h-full w-full items-center justify-center px-2 text-slate-400 transition group-hover:text-slate-700">
                        <ChevronRight size={17} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!props.rows.length && (
            <div className="px-5 py-14 text-center text-sm text-slate-500">
              No transactions match these filters.
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500">
          <p>Showing {firstEntry}-{lastEntry} of {props.count.toLocaleString("en-NG")} activity entries</p>
          <nav aria-label="Transaction pages" className="flex items-center gap-1">
            {props.previousHref ? (
              <Link href={props.previousHref} aria-label="Previous page" className="grid h-8 w-8 place-items-center rounded-full hover:bg-slate-100">
                <ChevronLeft size={16} aria-hidden="true" />
              </Link>
            ) : <span aria-disabled="true" className="grid h-8 w-8 place-items-center text-slate-300"><ChevronLeft size={16} aria-hidden="true" /></span>}
            {props.pageLinks.map((item, index) => {
              const previous = props.pageLinks[index - 1];
              return (
                <span key={item.page} className="flex items-center gap-1">
                  {previous && item.page - previous.page > 1 && <span className="px-1 text-slate-400">...</span>}
                  <Link href={item.href} aria-current={item.page === props.page ? "page" : undefined} className={`grid h-8 min-w-8 place-items-center rounded-full px-2 font-medium ${item.page === props.page ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                    {item.page}
                  </Link>
                </span>
              );
            })}
            {props.nextHref ? (
              <Link href={props.nextHref} aria-label="Next page" className="grid h-8 w-8 place-items-center rounded-full hover:bg-slate-100">
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            ) : <span aria-disabled="true" className="grid h-8 w-8 place-items-center text-slate-300"><ChevronRight size={16} aria-hidden="true" /></span>}
          </nav>
        </div>
      </section>

      {selected && (
        <>
          <button type="button" aria-label="Close transaction details" onClick={() => setSelected(null)} className="fixed inset-0 z-40 bg-slate-950/40" />
          <aside role="dialog" aria-modal="true" aria-labelledby="transaction-drawer-title" className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 id="transaction-drawer-title" className="font-semibold text-slate-900">Transaction Details</h2>
                <p className="mt-1 text-xs text-slate-500">{selected.reference}</p>
              </div>
              <button type="button" aria-label="Close transaction details" onClick={() => setSelected(null)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 px-5 py-6">
              <div className="rounded-2xl bg-slate-50 p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Amount</p>
                <p className={`mt-2 text-3xl font-semibold tabular-nums ${selected.direction === "credit" ? "text-emerald-600" : selected.direction === "debit" ? "text-rose-600" : "text-slate-900"}`}>
                  {selected.direction === "credit" ? "+" : selected.direction === "debit" ? "-" : ""}{formatNaira(selected.amountKobo)}
                </p>
                <span className={`mt-4 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusClasses(selected.status)}`}>
                  {formatTransactionStatus(selected.status)}
                </span>
              </div>
              <dl className="mt-6 divide-y divide-slate-100">
                {[
                  ["Destination", selected.destination],
                  ["Category", selected.category],
                  ["Date", formatTransactionDate(selected.createdAt)],
                  ["Transaction type", formatTransactionStatus(selected.type)],
                  ["Original reference", selected.rawReference],
                  ["Provider", selected.provider || "Internal ledger"],
                  ["Provider reference", selected.providerReference || "—"],
                  ["Description", selected.description || "Financial transaction"],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-4 py-3 text-sm">
                    <dt className="shrink-0 text-slate-500">{label}</dt>
                    <dd className="break-all text-right font-medium text-slate-800">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="border-t border-slate-100 p-5">
              <Link href={`/transactions/${selected.id}`} className="btn-primary w-full">View full receipt</Link>
            </div>
          </aside>
        </>
      )}
    </>
  );
}

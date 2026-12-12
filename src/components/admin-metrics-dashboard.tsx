"use client";

import { CheckCircle2, AlertTriangle, ShieldCheck, Activity } from "lucide-react";
import { formatNaira } from "@/lib/money";
import type { AdminPlatformMetrics } from "@/lib/admin/data";

function pct(value: number): string {
  return `${Number.isFinite(value) ? value.toFixed(1).replace(/\.0$/, "") : "0"}%`;
}

export function AdminMetricsDashboard({
  metrics,
}: {
  metrics: AdminPlatformMetrics;
}) {
  const funnelSteps = [
    {
      label: "Signup completion",
      sub: "Accounts created",
      rate: metrics.signupCompletionRate,
      color: "from-sky-600 to-sky-400",
      badge: "bg-sky-50 text-sky-700",
    },
    {
      label: "Email verification",
      sub: "Registered users verified",
      rate: metrics.emailVerificationRate,
      color: "from-indigo-600 to-indigo-400",
      badge: "bg-indigo-50 text-indigo-700",
    },
    {
      label: "KYC completion",
      sub: `${metrics.verifiedUsers} of ${metrics.totalUsers} users approved`,
      rate: metrics.kycCompletionRate,
      color: "from-violet-600 to-violet-400",
      badge: "bg-violet-50 text-violet-700",
    },
    {
      label: "Virtual account provisioning",
      sub: "Eligible users with salary account",
      rate: metrics.virtualAccountProvisioningRate,
      color: "from-cyan-600 to-cyan-400",
      badge: "bg-cyan-50 text-cyan-700",
    },
    {
      label: "Wallet creation",
      sub: "Users with ≥ 1 wallet",
      rate: metrics.walletCreationRate,
      color: "from-teal-600 to-teal-400",
      badge: "bg-teal-50 text-teal-700",
    },
    {
      label: "Beneficiary setup",
      sub: "Users with ≥ 1 beneficiary",
      rate: metrics.beneficiarySetupRate,
      color: "from-emerald-600 to-emerald-400",
      badge: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Split-rule activation",
      sub: "Users with ≥ 1 active rule",
      rate: metrics.splitRuleActivationRate,
      color: "from-amber-500 to-yellow-400",
      badge: "bg-amber-50 text-amber-800",
    },
  ];

  const completedSplits = Math.max(
    0,
    metrics.splitExecutions -
      metrics.pendingOutboundTransfers -
      metrics.failedOutboundTransfers
  );
  const totalOps = Math.max(1, metrics.splitExecutions);
  const completedShare = (completedSplits / totalOps) * 100;
  const pendingShare = (metrics.pendingOutboundTransfers / totalOps) * 100;
  const failedShare = (metrics.failedOutboundTransfers / totalOps) * 100;

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const segments = [
    { label: "Completed", count: completedSplits, share: completedShare, color: "#10b981" },
    { label: "Pending", count: metrics.pendingOutboundTransfers, share: pendingShare, color: "#f59e0b" },
    { label: "Failed", count: metrics.failedOutboundTransfers, share: failedShare, color: "#f43f5e" },
  ];
  let cumulative = 0;

  return (
    <section aria-label="Platform assessment metrics" className="space-y-6">
      {/* Row 1: Top Executive Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
            <span>Confirmed Pay-In Value</span>
            <Activity size={16} className="text-sky-600" />
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-slate-950">
            {formatNaira(metrics.salaryPayInKobo)}
          </div>
          <p className="mt-1 text-xs text-muted">
            {metrics.salaryPayInCount} confirmed salary pay-ins · {metrics.totalUsers} users
          </p>
        </div>

        <div className="surface p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
            <span>Successful Split Rate</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700">
            {pct(metrics.successfulSplitExecutionRate)}
          </div>
          <p className="mt-1 text-xs text-muted">
            {completedSplits} of {metrics.splitExecutions} eligible executions completed
          </p>
        </div>

        <div className="surface p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
            <span>Transfer Failure Rate</span>
            <AlertTriangle
              size={16}
              className={metrics.transferFailureRate > 0 ? "text-rose-600" : "text-slate-400"}
            />
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-950">
            {pct(metrics.transferFailureRate)}
          </div>
          <p className="mt-1 text-xs text-muted">
            {metrics.failedOutboundTransfers} failed · {metrics.pendingOutboundTransfers} pending
          </p>
        </div>

        <div className="surface p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
            <span>Duplicate Executions</span>
            <ShieldCheck
              size={16}
              className={metrics.duplicateExecutionCount === 0 ? "text-emerald-600" : "text-rose-600"}
            />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-950">
              {metrics.duplicateExecutionCount}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                metrics.duplicateExecutionCount === 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              {metrics.duplicateExecutionCount === 0 ? "Target met (0)" : "Action required"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">Idempotency & duplicate transfer guard</p>
        </div>
      </div>

      {/* Row 2: Onboarding Funnel Chart + Execution Health Donut */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="surface p-6 lg:col-span-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-950">
                Onboarding & Activation Funnel
              </h2>
              <p className="text-xs text-muted">
                Percentage progression from account creation to active split rules
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              {metrics.totalUsers} Total Users
            </span>
          </div>

          <div className="space-y-4">
            {funnelSteps.map((step) => (
              <div key={step.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-medium text-slate-900">{step.label}</span>
                    <span className="ml-2 text-xs text-muted">· {step.sub}</span>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${step.badge}`}
                  >
                    {pct(step.rate)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${step.color} transition-all duration-500`}
                    style={{ width: `${Math.min(100, Math.max(0, step.rate))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-5">
          <div className="surface p-6">
            <h2 className="text-base font-semibold text-slate-950">
              Split & Transfer Distribution
            </h2>
            <p className="text-xs text-muted">
              Outcome breakdown across {metrics.splitExecutions} split executions
            </p>

            <div className="mt-5 flex items-center gap-6">
              <div className="relative h-32 w-32 shrink-0">
                <svg viewBox="0 0 124 124" className="-rotate-90 h-full w-full">
                  <circle
                    cx="62"
                    cy="62"
                    r={radius}
                    fill="transparent"
                    stroke="#f1f5f9"
                    strokeWidth="16"
                  />
                  {metrics.splitExecutions > 0 &&
                    segments.map((seg) => {
                      const dash = (seg.share / 100) * circumference;
                      const offset = -((cumulative / 100) * circumference);
                      cumulative += seg.share;
                      return (
                        <circle
                          key={seg.label}
                          cx="62"
                          cy="62"
                          r={radius}
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth="16"
                          strokeDasharray={`${dash} ${circumference}`}
                          strokeDashoffset={offset}
                        />
                      );
                    })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold text-slate-950">
                    {pct(metrics.successfulSplitExecutionRate)}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-muted">
                    Success
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 text-xs">
                {segments.map((seg) => (
                  <div key={seg.label} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {seg.count} ({pct(seg.share)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="surface flex-1 p-6">
            <h2 className="text-base font-semibold text-slate-950">
              Governance, Retention & Support
            </h2>
            <div className="mt-4 space-y-3.5 text-sm">
              <MetricRow
                label="Transaction reconciliation rate"
                value={pct(metrics.transactionReconciliationRate)}
                barColor="bg-emerald-500"
                percent={metrics.transactionReconciliationRate}
              />
              <MetricRow
                label="Receipt & statement availability"
                value={pct(metrics.receiptStatementAvailabilityRate)}
                barColor="bg-sky-500"
                percent={metrics.receiptStatementAvailabilityRate}
              />
              <MetricRow
                label="Active user retention"
                value={pct(metrics.activeUserRetentionRate)}
                barColor="bg-violet-500"
                percent={metrics.activeUserRetentionRate}
              />
              <MetricRow
                label={`Support contact rate (${metrics.supportTicketCount} contacts)`}
                value={pct(metrics.supportContactRate)}
                barColor="bg-amber-500"
                percent={metrics.supportContactRate}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function MetricRow({
  label,
  value,
  barColor,
  percent,
}: {
  label: string;
  value: string;
  barColor: string;
  percent: number;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-bold tabular-nums text-slate-950">{value}</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${barColor}`}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
    </div>
  );
}
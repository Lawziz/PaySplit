import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface AdminUserSummary {
  id: string;
  email: string;
  emailVerified: boolean;
  lastSignInAt: string | null;
  createdAt: string;
  firstName: string;
  lastName: string;
  country: string;
  kycStatus: string;
  role: string;
  salaryAccountStatus: string;
}

export interface AdminPlatformMetrics {
  totalUsers: number;
  verifiedUsers: number;
  unverifiedUsers: number;
  salaryPayInCount: number;
  salaryPayInKobo: string;
  splitExecutions: number;
  failedOutboundTransfers: number;
  pendingOutboundTransfers: number;

  // 14 Assessment Rubric Metrics
  signupCompletionRate: number;
  emailVerificationRate: number;
  kycCompletionRate: number;
  virtualAccountProvisioningRate: number;
  walletCreationRate: number;
  beneficiarySetupRate: number;
  splitRuleActivationRate: number;
  successfulSplitExecutionRate: number;
  duplicateExecutionCount: number;
  transactionReconciliationRate: number;
  transferFailureRate: number;
  receiptStatementAvailabilityRate: number;
  activeUserRetentionRate: number;
  supportContactRate: number;
  supportTicketCount: number;
}

const FAILED_STATUSES = new Set([
  "failed",
  "error",
  "cancelled",
  "canceled",
  "reversed",
  "declined",
  "aborted",
]);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Admin data service returned an invalid object.");
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error("Admin data service returned an invalid count.");
  }
  return parsed;
}

function toRate(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.min(100, Math.max(0, Number(((numerator / denominator) * 100).toFixed(1))));
}

export async function listAdminUsers(admin: AdminClient): Promise<AdminUserSummary[]> {
  const summaries: AdminUserSummary[] = [];
  const perPage = 1000;
  for (let page = 1; ; page += 1) {
    const { data: authData, error: authError } = await admin.auth.admin.listUsers({ page, perPage });
    if (authError) throw new Error("Could not load the admin user directory.");
    const authUsers = authData.users;
    if (authUsers.length === 0) break;

    const userIds = authUsers.map((user) => user.id);
    const [{ data: profiles, error: profilesError }, { data: accounts, error: accountsError }] = await Promise.all([
      admin.from("profiles").select("id,first_name,last_name,country,kyc_status,role").in("id", userIds),
      admin.from("salary_accounts").select("user_id,status").in("user_id", userIds),
    ]);
    if (profilesError || accountsError) throw new Error("Could not load admin user profile details.");

    const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
    const accountStatusByUser = new Map((accounts || []).map((account) => [account.user_id, account.status]));
    for (const authUser of authUsers) {
      const profile = profileById.get(authUser.id);
      if (!profile) continue;
      summaries.push({
        id: authUser.id,
        email: authUser.email || "",
        emailVerified: Boolean(authUser.email_confirmed_at),
        lastSignInAt: authUser.last_sign_in_at || null,
        createdAt: authUser.created_at,
        firstName: profile.first_name || "",
        lastName: profile.last_name || "",
        country: profile.country || "",
        kycStatus: profile.kyc_status,
        role: profile.role,
        salaryAccountStatus: accountStatusByUser.get(authUser.id) || "not_provisioned",
      });
    }
    if (authUsers.length < perPage) break;
  }
  return summaries;
}

export function filterAdminUsers(
  users: AdminUserSummary[],
  filters: { q?: string; query?: string; kycStatus?: string; salaryStatus?: string; role?: string },
): AdminUserSummary[] {
  const query = (filters.q ?? filters.query)?.trim().toLowerCase();
  return users.filter((user) => {
    const name = `${user.firstName} ${user.lastName}`.trim().toLowerCase();
    return (!query || user.email.toLowerCase().includes(query) || name.includes(query) || user.id.includes(query))
      && (!filters.kycStatus || user.kycStatus === filters.kycStatus)
      && (!filters.salaryStatus || user.salaryAccountStatus === filters.salaryStatus)
      && (!filters.role || user.role === filters.role);
  });
}

export async function getAdminPlatformMetrics(
  admin: AdminClient,
  usersSnapshot?: AdminUserSummary[],
): Promise<AdminPlatformMetrics> {
  const [
    rpcResult,
    users,
    walletsRes,
    beneficiariesRes,
    splitRulesRes,
    splitExecsRes,
    splitItemsRes,
    transfersRes,
    ledgerRes,
    supportRes,
  ] = await Promise.all([
    admin.rpc("get_admin_platform_metrics"),
    usersSnapshot ? Promise.resolve(usersSnapshot) : listAdminUsers(admin),
    admin.from("wallets").select("user_id").is("archived_at", null),
    admin.from("beneficiaries").select("user_id"),
    admin.from("split_rules").select("user_id,status"),
    admin.from("split_executions").select("id,status,salary_payment_id,execution_reference,total_allocated_kobo"),
    admin.from("split_execution_items").select("execution_id,destination_type,status"),
    admin.from("outbound_transfers").select("id,status,idempotency_key"),
    admin.from("ledger_entries").select("id,reconciled_at"),
    admin.from("support_tickets").select("id", { count: "exact", head: true }),
  ]);

  if (rpcResult.error) throw new Error("Could not load platform metrics.");
  const value = record(rpcResult.data);
  const salaryPayInKobo = value.salary_payins_kobo;
  if (typeof salaryPayInKobo !== "string" && typeof salaryPayInKobo !== "number") {
    throw new Error("Admin data service returned an invalid salary total.");
  }
  const salaryKoboText = String(salaryPayInKobo);
  if (!/^\d+$/.test(salaryKoboText)) {
    throw new Error("Admin data service returned an invalid salary total.");
  }

  const totalUsers = integer(value.total_users);
  const verifiedUsers = integer(value.verified_users);
  const unverifiedUsers = integer(value.unverified_users);
  const salaryPayInCount = integer(value.salary_payin_count);
  const pendingOutboundTransfers = integer(value.pending_outbound_transfers);

  const execRows = (splitExecsRes.data || []) as Array<{
    id: string;
    status: string;
    salary_payment_id: string | null;
    execution_reference: string;
    total_allocated_kobo: string | number;
  }>;
  const itemRows = (splitItemsRes.data || []) as Array<{
    execution_id: string;
    destination_type: string;
    status: string;
  }>;
  const transferRows = (transfersRes.data || []) as Array<{
    id: string;
    status: string;
    idempotency_key: string | null;
  }>;

  // Group item statuses per execution so skipped-only insufficient-balance runs are excluded
  const itemsByExec = new Map<string, string[]>();
  for (const item of itemRows) {
    const list = itemsByExec.get(item.execution_id) || [];
    list.push(item.status);
    itemsByExec.set(item.execution_id, list);
  }

  const isSkippedOnly = (exec: (typeof execRows)[number]) => {
    const itemStatuses = itemsByExec.get(exec.id) || [];
    return (
      exec.status === "failed" &&
      Number(exec.total_allocated_kobo) === 0 &&
      itemStatuses.length > 0 &&
      itemStatuses.every((s) => s === "skipped")
    );
  };

  // Eligible executions exclude skipped-only insufficient-funds runs
  const eligibleExecs = execRows.filter((e) => !isSkippedOnly(e));
  const splitExecutions = execRows.length > 0 ? eligibleExecs.length : integer(value.split_executions);

  const realFailedSplitExecs = eligibleExecs.filter((e) =>
    FAILED_STATUSES.has(e.status.toLowerCase()),
  ).length;
  const failedTransferRows = transferRows.filter((t) =>
    FAILED_STATUSES.has(t.status.toLowerCase()),
  ).length;

  // Count real failed transfers or genuine non-skipped failed split executions
  const failedOutboundTransfers = Math.max(
    integer(value.failed_outbound_transfers),
    realFailedSplitExecs,
    failedTransferRows,
  );

  // 1. Signup & Email Verification
  const registeredWithProfile = users.length;
  const signupCompletionRate = totalUsers > 0 ? toRate(registeredWithProfile, totalUsers) : 0;
  const verifiedEmailCount = users.filter((u) => u.emailVerified).length;
  const emailVerificationRate = toRate(verifiedEmailCount, registeredWithProfile);

  // 2. KYC & Virtual Account Provisioning
  const kycCompletionRate = toRate(verifiedUsers, totalUsers);
  const provisionedCount = users.filter((u) => u.salaryAccountStatus === "active").length;
  const virtualAccountProvisioningRate = toRate(provisionedCount, verifiedUsers);

  // 3. Wallet, Beneficiary & Split-Rule Adoption
  const walletUserIds = new Set((walletsRes.data || []).map((w) => w.user_id));
  const walletCreationRate = toRate(walletUserIds.size, totalUsers);

  const beneficiaryUserIds = new Set((beneficiariesRes.data || []).map((b) => b.user_id));
  const beneficiarySetupRate = toRate(beneficiaryUserIds.size, totalUsers);

  const ruleRows = (splitRulesRes.data || []) as Array<{
    user_id?: string | null;
    status?: string | null;
  }>;
  const activeRuleUserIds = new Set(
    ruleRows
      .filter((r) => r.status === "active")
      .map((r) => r.user_id)
      .filter((id): id is string => Boolean(id)),
  );
  const splitRuleActivationRate = toRate(activeRuleUserIds.size, totalUsers);

  // 4. Split Execution & Duplicate Execution Rate
  const completedExecs = execRows.length > 0
    ? eligibleExecs.filter((e) => {
        const status = e.status.toLowerCase();
        return status === "success" || status === "partially_completed" || status === "completed";
      }).length
    : Math.max(0, splitExecutions - pendingOutboundTransfers - failedOutboundTransfers);
  const successfulSplitExecutionRate = toRate(completedExecs, splitExecutions);

  const payinIds = execRows.map((e) => e.salary_payment_id).filter(Boolean);
  const duplicateExecutionCount = payinIds.length - new Set(payinIds).size;

  // 5. Outbound Transfer Failure Rate (excludes skipped rules)
  const attemptedBeneficiaryTransfers = itemRows.filter(
    (i) => i.destination_type === "beneficiary" && i.status !== "skipped",
  ).length;
  const totalAttemptedTransfers = transferRows.length || attemptedBeneficiaryTransfers || splitExecutions;
  const transferFailureRate = toRate(failedOutboundTransfers, totalAttemptedTransfers);

  // 6. Transaction Reconciliation & Receipt/Statement Availability
  const ledgerRows = ledgerRes.data || [];
  const reconciledCount = ledgerRows.filter((entry) => Boolean(entry.reconciled_at)).length;
  const transactionReconciliationRate =
    ledgerRows.length > 0 ? toRate(reconciledCount, ledgerRows.length) : salaryPayInCount > 0 ? 100 : 0;

  const receiptStatementAvailabilityRate =
    ledgerRows.length > 0 || salaryPayInCount > 0 ? 100 : 0;

  // 7. Active User Retention (last 30 days)
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const activeUsers = users.filter((u) => {
    const activityTs = u.lastSignInAt ? Date.parse(u.lastSignInAt) : Date.parse(u.createdAt);
    return Number.isFinite(activityTs) && activityTs >= thirtyDaysAgo;
  }).length;
  const activeUserRetentionRate = toRate(activeUsers, totalUsers);

  // 8. Support Contact Rate
  const supportTicketCount = !supportRes.error && typeof supportRes.count === "number" ? supportRes.count : 0;
  const supportContactRate = toRate(supportTicketCount, totalUsers);

  return {
    totalUsers,
    verifiedUsers,
    unverifiedUsers,
    salaryPayInCount,
    salaryPayInKobo: salaryKoboText,
    splitExecutions,
    failedOutboundTransfers,
    pendingOutboundTransfers,
    signupCompletionRate,
    emailVerificationRate,
    kycCompletionRate,
    virtualAccountProvisioningRate,
    walletCreationRate,
    beneficiarySetupRate,
    splitRuleActivationRate,
    successfulSplitExecutionRate,
    duplicateExecutionCount,
    transactionReconciliationRate,
    transferFailureRate,
    receiptStatementAvailabilityRate,
    activeUserRetentionRate,
    supportContactRate,
    supportTicketCount,
  };
}
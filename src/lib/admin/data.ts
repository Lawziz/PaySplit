import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface AdminUserSummary {
  id: string;
  email: string;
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
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Admin data service returned an invalid object.");
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error("Admin data service returned an invalid count.");
  return parsed;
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
  filters: { query?: string; kycStatus?: string; salaryStatus?: string; role?: string },
): AdminUserSummary[] {
  const query = filters.query?.trim().toLowerCase();
  return users.filter((user) => {
    const name = `${user.firstName} ${user.lastName}`.trim().toLowerCase();
    return (!query || user.email.toLowerCase().includes(query) || name.includes(query) || user.id.includes(query))
      && (!filters.kycStatus || user.kycStatus === filters.kycStatus)
      && (!filters.salaryStatus || user.salaryAccountStatus === filters.salaryStatus)
      && (!filters.role || user.role === filters.role);
  });
}

export async function getAdminPlatformMetrics(admin: AdminClient): Promise<AdminPlatformMetrics> {
  const { data, error } = await admin.rpc("get_admin_platform_metrics");
  if (error) throw new Error("Could not load platform metrics.");
  const value = record(data);
  const salaryPayInKobo = value.salary_payins_kobo;
  if (typeof salaryPayInKobo !== "string" && typeof salaryPayInKobo !== "number") {
    throw new Error("Admin data service returned an invalid salary total.");
  }
  const salaryKoboText = String(salaryPayInKobo);
  if (!/^\d+$/.test(salaryKoboText)) throw new Error("Admin data service returned an invalid salary total.");
  return {
    totalUsers: integer(value.total_users),
    verifiedUsers: integer(value.verified_users),
    unverifiedUsers: integer(value.unverified_users),
    salaryPayInCount: integer(value.salary_payin_count),
    salaryPayInKobo: salaryKoboText,
    splitExecutions: integer(value.split_executions),
    failedOutboundTransfers: integer(value.failed_outbound_transfers),
    pendingOutboundTransfers: integer(value.pending_outbound_transfers),
  };
}

import { randomUUID } from "node:crypto";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { AdminMetricsDashboard } from "@/components/admin-metrics-dashboard";
import { AdminPayInPanel } from "@/components/admin-pay-in-panel";
import { PageHeading } from "@/components/page-heading";
import { AdminForbiddenError, requireAdmin, requireUser } from "@/lib/auth";
import { filterAdminUsers, getAdminPlatformMetrics, listAdminUsers } from "@/lib/admin/data";

type SearchParams = Promise<{
  q?: string;
  kycStatus?: string;
  salaryStatus?: string;
  role?: string;
}>;

const kycStatuses = [
  "not_started",
  "in_progress",
  "pending_review",
  "action_required",
  "approved",
  "rejected",
  "reverification_required",
];
const salaryStatuses = ["not_provisioned", "provisioning", "active", "failed"];

export default async function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  const { user } = await requireUser();
  let context: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    context = await requireAdmin(user.id);
  } catch (error) {
    if (error instanceof AdminForbiddenError) forbidden();
    throw error;
  }

  const filters = await searchParams;
  const allUsers = await listAdminUsers(context.admin);
  const metrics = await getAdminPlatformMetrics(context.admin, allUsers);

  const { error: auditError } = await context.admin.from("admin_audit_logs").insert({
    admin_user_id: user.id,
    actor_type: "admin",
    action: "admin_platform_overview_viewed",
    target_type: "platform",
    metadata: {
      user_count_returned: allUsers.length,
      filters_applied: Boolean(filters.q || filters.kycStatus || filters.salaryStatus || filters.role),
    },
    event_reference: `admin-overview:${user.id}:${randomUUID()}`,
  });
  if (auditError) throw new Error("Could not record the admin overview access event.");

  const users = filterAdminUsers(allUsers, filters);
  const payInTargets = allUsers.filter(
    (item) => item.kycStatus === "approved" && item.salaryAccountStatus === "active",
  );

  return (
    <div className="space-y-7">
      <PageHeading
        title="Admin overview"
        description="Platform health, user access and sandbox operations."
      />

      <AdminMetricsDashboard metrics={metrics} />

      <AdminPayInPanel users={payInTargets} />

      <section className="surface p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">Users</h2>
          <p className="mt-1 text-sm text-muted">
            Search by name, email or user ID and filter by verification, salary account and role.
          </p>
        </div>
        <form method="get" action="/admin" className="mt-5 grid gap-3 md:grid-cols-5">
          <label className="text-sm font-medium md:col-span-2">
            Search
            <input
              name="q"
              defaultValue={filters.q || ""}
              className="input mt-2 w-full"
              placeholder="Name, email or user ID"
            />
          </label>
          <label className="text-sm font-medium">
            KYC status
            <select name="kycStatus" defaultValue={filters.kycStatus || ""} className="input mt-2 w-full">
              <option value="">All statuses</option>
              {kycStatuses.map((status) => (
                <option value={status} key={status}>
                  {status.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Salary account
            <select name="salaryStatus" defaultValue={filters.salaryStatus || ""} className="input mt-2 w-full">
              <option value="">All statuses</option>
              {salaryStatuses.map((status) => (
                <option value={status} key={status}>
                  {status.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Role
            <select name="role" defaultValue={filters.role || ""} className="input mt-2 w-full">
              <option value="">All roles</option>
              <option value="customer">Customer</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <div className="flex items-end gap-3 md:col-span-5">
            <button className="button-primary" type="submit">
              Apply filters
            </button>
            <Link className="button-secondary" href="/admin">
              Clear
            </Link>
          </div>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-muted">
                <th className="py-3 pr-4">Name / email</th>
                <th className="py-3 pr-4">Country</th>
                <th className="py-3 pr-4">KYC</th>
                <th className="py-3 pr-4">Salary account</th>
                <th className="py-3 pr-4">Role</th>
                <th className="py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id} className="border-b border-slate-100">
                  <td className="py-3 pr-4">
                    <div className="font-medium">
                      {item.firstName} {item.lastName}
                    </div>
                    <div className="text-xs text-muted">{item.email}</div>
                  </td>
                  <td className="py-3 pr-4">{item.country || "—"}</td>
                  <td className="py-3 pr-4">{item.kycStatus.replaceAll("_", " ")}</td>
                  <td className="py-3 pr-4">{item.salaryAccountStatus.replaceAll("_", " ")}</td>
                  <td className="py-3 pr-4">{item.role}</td>
                  <td className="py-3">
                    <Link
                      className="font-semibold text-sky-700 hover:underline"
                      href={`/admin/users/${item.id}`}
                    >
                      Open profile
                    </Link>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td className="py-6 text-center text-muted" colSpan={6}>
                    No users match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
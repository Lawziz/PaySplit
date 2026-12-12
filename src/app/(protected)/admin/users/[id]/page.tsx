import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, forbidden } from "next/navigation";
import { AdminPayInPanel } from "@/components/admin-pay-in-panel";
import { AdminKycReview } from "@/components/admin-kyc-review";
import { PageHeading } from "@/components/page-heading";
import { AdminForbiddenError, requireAdmin, requireUser } from "@/lib/auth";
import { getUserLedgerBalances } from "@/lib/domain/ledger";
import { formatNaira } from "@/lib/money";
import type { AdminUserSummary } from "@/lib/admin/data";

function maskAccountNumber(value: string | null): string {
  if (!value) return "Not available";
  return `****${value.slice(-4)}`;
}

function maskPhone(value: string | null): string {
  if (!value) return "—";
  return `••••${value.slice(-4)}`;
}

function errorOnQuery(error: { message?: string } | null, label: string) {
  if (error) throw new Error(`Could not load ${label}.`);
}

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user: adminUser } = await requireUser();
  let context: Awaited<ReturnType<typeof requireAdmin>>;
  try {
    context = await requireAdmin(adminUser.id);
  } catch (error) {
    if (error instanceof AdminForbiddenError) forbidden();
    throw error;
  }

  const admin = context.admin;
  const { data: authRecord, error: authError } = await admin.auth.admin.getUserById(id);
  if (authError || !authRecord.user) notFound();

  const [
    { data: profile, error: profileError },
    { data: kycHistory, error: kycError },
    { data: salaryAccount, error: salaryError },
    { data: wallets, error: walletsError },
    { data: beneficiaries, error: beneficiariesError },
    { data: rules, error: rulesError },
    { data: executions, error: executionsError },
  ] = await Promise.all([
    admin.from("profiles").select("id,first_name,last_name,country,phone,role,kyc_status,expected_salary_day,created_at").eq("id", id).maybeSingle(),
    admin.from("kyc_verifications").select("id,reference_id,provider_reference,identity_type,identifier_masked,identity_status,face_status,liveness_status,overall_status,attempt_count,created_at,updated_at").eq("user_id", id).order("created_at", { ascending: false }).limit(50),
    admin.from("salary_accounts").select("id,provider,provider_reference,bank_name,account_name,account_number,status,created_at").eq("user_id", id).maybeSingle(),
    admin.from("wallets").select("id,name,category,status,target_kobo,created_at").eq("user_id", id).order("created_at", { ascending: false }),
    admin.from("beneficiaries").select("id,name,bank_name,bank_code,account_number_masked,verification_status,archived_at,created_at").eq("user_id", id).order("created_at", { ascending: false }),
    admin.from("split_rules").select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status,created_at").eq("user_id", id).order("priority", { ascending: true }),
    admin.from("split_executions").select("id,execution_reference,execution_type,status,original_salary_kobo,total_allocated_kobo,remaining_kobo,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  errorOnQuery(profileError, "user profile");
  errorOnQuery(kycError, "KYC history");
  errorOnQuery(salaryError, "salary account");
  errorOnQuery(walletsError, "wallets");
  errorOnQuery(beneficiariesError, "beneficiaries");
  errorOnQuery(rulesError, "split rules");
  errorOnQuery(executionsError, "split executions");
  if (!profile) notFound();

  const executionIds = (executions || []).map((execution) => execution.id);
  const { data: transferItems, error: transfersError } = executionIds.length
    ? await admin.from("split_execution_items")
      .select("id,execution_id,destination_type,requested_kobo,allocated_kobo,status,reason,transfer_reference,provider_reference,created_at")
      .in("execution_id", executionIds)
      .eq("destination_type", "beneficiary")
      .order("created_at", { ascending: false })
      .limit(100)
    : { data: [], error: null };
  errorOnQuery(transfersError, "beneficiary transfer history");

  const [ledgerBalances, auditResult] = await Promise.all([
    getUserLedgerBalances(id, admin),
    admin.from("admin_audit_logs").insert({
      admin_user_id: adminUser.id,
      actor_type: "admin",
      action: "admin_user_detail_viewed",
      target_type: "user",
      target_id: id,
      metadata: { sections: ["kyc", "salary_account", "wallets", "beneficiaries", "split_rules", "executions", "transfers"] },
      event_reference: `admin-user-view:${adminUser.id}:${id}:${randomUUID()}`,
    }),
  ]);
  errorOnQuery(auditResult.error, "admin audit event");

  const userSummary: AdminUserSummary = {
    id,
    email: authRecord.user.email || "",
    firstName: profile.first_name || "",
    lastName: profile.last_name || "",
    country: profile.country || "",
    kycStatus: profile.kyc_status,
    role: profile.role,
    salaryAccountStatus: salaryAccount?.status || "not_provisioned",
    emailVerified: Boolean(authRecord.user.email_confirmed_at),
    lastSignInAt: authRecord.user.last_sign_in_at ?? null,
    createdAt: profile.created_at || authRecord.user.created_at || new Date().toISOString(),
  };
  const walletBalances = new Map(ledgerBalances
    .filter((balance) => balance.accountCode.startsWith("wallet:"))
    .map((balance) => [balance.accountCode.slice("wallet:".length), balance.balanceKobo]));
  const rulesByDestination = new Map((rules || []).map((rule) => [`${rule.destination_type}:${rule.destination_id}`, rule]));
  const executionById = new Map((executions || []).map((execution) => [execution.id, execution]));

  return <div className="space-y-7">
    <PageHeading
      title={`${profile.first_name || ""} ${profile.last_name || ""}`.trim() || "User details"}
      description={authRecord.user.email || id}
      action={<Link href="/admin" className="button-secondary">Back to admin</Link>}
    />

    <section className="surface grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
      <Info label="Email" value={authRecord.user.email || "—"} />
      <Info label="Country / phone" value={`${profile.country || "—"} / ${maskPhone(profile.phone)}`} />
      <Info label="KYC / role" value={`${profile.kyc_status} / ${profile.role}`} />
      <Info label="Expected salary day" value={profile.expected_salary_day ? String(profile.expected_salary_day) : "Not set"} />
    </section>

    <AdminPayInPanel users={[]} targetUser={userSummary} />

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">KYC verification history</h2>
      <div className="mt-4 divide-y divide-slate-100">
        {(kycHistory || []).map((item) => <div key={item.id} className="grid gap-2 py-3 text-sm sm:grid-cols-4">
          <div className="font-medium">{item.overall_status.replaceAll("_", " ")}</div>
          <div>{item.identity_type?.toUpperCase() || "Identity"} · {item.identifier_masked || "masked identifier unavailable"}</div>
          <div>Identity {item.identity_status} · face {item.face_status} · liveness {item.liveness_status}</div>
          <div className="text-xs text-muted">{new Date(item.created_at).toLocaleString("en-NG")}</div>
          <div className="sm:col-span-4">
            <AdminKycReview
              userId={id}
              verificationId={item.id}
              overallStatus={item.overall_status}
              identityStatus={item.identity_status}
              faceStatus={item.face_status}
              livenessStatus={item.liveness_status}
            />
          </div>
        </div>)}
        {(!kycHistory || kycHistory.length === 0) && <p className="py-4 text-sm text-muted">No verification attempts.</p>}
      </div>
    </section>

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">Salary account</h2>
      {salaryAccount ? <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Status" value={salaryAccount.status} />
        <Info label="Bank" value={salaryAccount.bank_name || "—"} />
        <Info label="Account name" value={salaryAccount.account_name || "—"} />
        <Info label="Account number" value={maskAccountNumber(salaryAccount.account_number)} />
      </div> : <p className="mt-2 text-sm text-muted">No salary account record.</p>}
    </section>

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">Wallets</h2>
      <div className="mt-3 divide-y divide-slate-100">
        {(wallets || []).map((wallet) => <div key={wallet.id} className="grid gap-2 py-3 text-sm sm:grid-cols-4">
          <div className="font-medium">{wallet.name}</div><div>{wallet.category} · {wallet.status}</div>
          <div>Balance {formatNaira(walletBalances.get(wallet.id) || "0")} / Goal {wallet.target_kobo ? formatNaira(String(wallet.target_kobo)) : "—"}</div>
          <div>{rulesByDestination.has(`wallet:${wallet.id}`) ? `Rule: ${rulesByDestination.get(`wallet:${wallet.id}`)?.name}` : "No linked split rule"}</div>
        </div>)}
        {(!wallets || wallets.length === 0) && <p className="py-4 text-sm text-muted">No wallets.</p>}
      </div>
    </section>

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">Beneficiaries</h2>
      <div className="mt-3 divide-y divide-slate-100">
        {(beneficiaries || []).map((beneficiary) => <div key={beneficiary.id} className="grid gap-2 py-3 text-sm sm:grid-cols-4">
          <div className="font-medium">{beneficiary.name}</div><div>{beneficiary.bank_name} · ****{beneficiary.account_number_masked?.slice(-4) || "****"}</div>
          <div>{beneficiary.verification_status}{beneficiary.archived_at ? " · archived" : ""}</div>
          <div>{rulesByDestination.has(`beneficiary:${beneficiary.id}`) ? `Rule: ${rulesByDestination.get(`beneficiary:${beneficiary.id}`)?.name}` : "No linked split rule"}</div>
        </div>)}
        {(!beneficiaries || beneficiaries.length === 0) && <p className="py-4 text-sm text-muted">No beneficiaries.</p>}
      </div>
    </section>

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">Split rules</h2>
      <div className="mt-3 divide-y divide-slate-100">
        {(rules || []).map((rule) => <div key={rule.id} className="grid gap-2 py-3 text-sm sm:grid-cols-4">
          <div className="font-medium">{rule.name}</div><div>{rule.allocation_method} · {rule.allocation_value} · priority {rule.priority}</div>
          <div>{rule.destination_type} · {rule.status}</div><div className="break-all text-xs text-muted">{rule.destination_id}</div>
        </div>)}
        {(!rules || rules.length === 0) && <p className="py-4 text-sm text-muted">No split rules.</p>}
      </div>
    </section>

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">Recent split executions</h2>
      <div className="mt-3 divide-y divide-slate-100">
        {(executions || []).map((execution) => <div key={execution.id} className="grid gap-2 py-3 text-sm sm:grid-cols-5">
          <div className="font-medium">{execution.execution_type} · {execution.status}</div>
          <div>Salary {formatNaira(String(execution.original_salary_kobo))}</div>
          <div>Allocated {formatNaira(String(execution.total_allocated_kobo))}</div>
          <div>Remaining {formatNaira(String(execution.remaining_kobo))}</div>
          <div className="text-xs text-muted">{new Date(execution.created_at).toLocaleString("en-NG")}</div>
        </div>)}
        {(!executions || executions.length === 0) && <p className="py-4 text-sm text-muted">No split executions.</p>}
      </div>
    </section>

    <section className="surface p-5">
      <h2 className="text-lg font-semibold">Beneficiary transfer logs</h2>
      <div className="mt-3 divide-y divide-slate-100">
        {(transferItems || []).map((item) => <div key={item.id} className="grid gap-2 py-3 text-sm sm:grid-cols-4">
          <div className="font-medium">{item.status} · {formatNaira(String(item.requested_kobo))}</div>
          <div>{executionById.get(item.execution_id)?.execution_type || "split"} execution</div>
          <div className="break-all text-xs text-muted">{item.transfer_reference || item.provider_reference || "No provider reference"}</div>
          <div className="text-xs">{item.reason || "—"}</div>
        </div>)}
        {(!transferItems || transferItems.length === 0) && <p className="py-4 text-sm text-muted">No beneficiary transfer logs.</p>}
      </div>
    </section>
  </div>;
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><div className="text-xs text-muted">{label}</div><div className="mt-1 break-words font-medium">{value}</div></div>;
}
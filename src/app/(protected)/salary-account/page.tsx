import { PageHeading } from "@/components/page-heading";
import { SalaryAccountControls } from "@/components/salary-account-controls";
import { VirtualCard } from "@/components/virtual-card";
import { requireUser } from "@/lib/auth";
import { getLedgerAccountBalance } from "@/lib/domain/ledger";
import { formatNaira } from "@/lib/money";
import { CreditCard } from "lucide-react";

export default async function SalaryAccountPage() {
  const { supabase, user } = await requireUser();
  const [{ data: account }, { data: profile }] = await Promise.all([
    supabase.from("salary_accounts")
      .select("account_name,account_number,bank_name,status,provider,provider_reference")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("profiles").select("expected_salary_day").eq("id", user.id).maybeSingle(),
  ]);
  const salaryBalance = account?.account_number ? await getLedgerAccountBalance(user.id, "salary_account") : 0;
  return <>
    <PageHeading title="Salary account" description="Your dedicated collection account for confirmed salary payments." />
    <div className="surface max-w-2xl p-6">
      {account?.account_number
        ? <>
          <VirtualCard variant="salary" className="min-h-[250px]">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75">PaySplit salary account</p><p className="mt-1 text-sm font-medium">{account.bank_name || "Collection account"}</p></div>
              <span className="rounded-xl border border-white/20 bg-white/10 p-2.5"><CreditCard size={19} aria-hidden="true" /></span>
            </div>
            <div className="mt-7">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/70">Account number</p>
              <p className="mt-1 text-2xl font-semibold tracking-[0.12em]">{account.account_number}</p>
            </div>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-white/20 pt-4">
              <div><p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/65">Account name</p><p className="mt-1 text-sm font-medium">{account.account_name || "—"}</p></div>
              <div className="text-right"><p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/65">Available balance</p><p className="mt-1 text-lg font-semibold">{formatNaira(salaryBalance)}</p></div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/75">
              <span>Provisioning · {account.status.replaceAll("_", " ")}{account.provider === "paystack_sandbox" ? " · Sandbox test account" : ""}</span>
            </div>
          </VirtualCard>
        </>
        : <>
          <h2 className="text-lg font-semibold">Salary account {account?.status === "provisioning" ? "is being prepared" : "not available yet"}</h2>
          <p className="mt-2 text-sm text-muted">
            {account?.status === "provisioning"
              ? "Your approved identity verification is complete. We are provisioning your salary account."
              : account?.status === "failed"
                ? "We could not finish provisioning your salary account. Please contact support so we can safely retry."
                : "A salary account is provisioned automatically after identity and liveness verification are approved."}
          </p>
          {account?.status && <p className="mt-4 text-sm capitalize text-muted">Provisioning status: {account.status}</p>}
        </>}
      <SalaryAccountControls account={account} expectedSalaryDay={profile?.expected_salary_day ?? null} />
    </div>
  </>;
}

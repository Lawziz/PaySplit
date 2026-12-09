import { PageHeading } from "@/components/page-heading";
import { SalaryAccountControls } from "@/components/salary-account-controls";
import { requireUser } from "@/lib/auth";

export default async function SalaryAccountPage() {
  const { supabase, user } = await requireUser();
  const [{ data: account }, { data: profile }] = await Promise.all([
    supabase.from("salary_accounts")
      .select("account_name,account_number,bank_name,status,provider,provider_reference")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("profiles").select("expected_salary_day").eq("id", user.id).maybeSingle(),
  ]);
  return <>
    <PageHeading title="Salary account" description="Your dedicated collection account for confirmed salary payments." />
    <div className="surface max-w-2xl p-6">
      {account?.account_number
        ? <>
          <div className="eyebrow">Account details</div>
          <h2 className="mt-2 text-xl font-semibold">{account.bank_name || "Salary account"}</h2>
          <div className="mt-6 space-y-4">
            <div><div className="text-xs text-muted">Account name</div><div className="mt-1">{account.account_name || "—"}</div></div>
            <div><div className="text-xs text-muted">Account number</div><div className="mt-1 text-2xl font-bold tracking-widest">{account.account_number}</div></div>
            <div><div className="text-xs text-muted">Provisioning status</div><div className="mt-1 capitalize">{account.status.replaceAll("_", " ")}{account.provider === "paystack_sandbox" ? " (sandbox test account)" : ""}</div></div>
          </div>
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

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BeneficiaryArchiveButton } from "@/components/beneficiary-archive-button";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

export default async function BeneficiaryDetailPage(context: RouteContext) {
  const { id } = await context.params;
  const { supabase, user } = await requireUser();
  const { data: beneficiary, error: beneficiaryError } = await supabase.from("beneficiaries")
    .select("id,name,category,bank_name,bank_code,account_name,account_number_masked,verification_status,narration,archived_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (beneficiaryError) throw new Error("Could not load beneficiary details.");
  if (!beneficiary) notFound();

  const admin = createAdminClient();
  const [{ data: rule, error: ruleError }, { data: items, error: itemsError }] = await Promise.all([
    supabase.from("split_rules").select("id,name,status").eq("user_id", user.id).eq("destination_type", "beneficiary").eq("destination_id", id).neq("status", "archived").maybeSingle(),
    admin.from("split_execution_items").select("id,execution_id,requested_kobo,allocated_kobo,status,reason,transfer_reference,provider_reference,created_at")
      .eq("destination_type", "beneficiary").eq("destination_id", id).order("created_at", { ascending: false }).limit(25),
  ]);
  if (ruleError || itemsError) throw new Error("Could not load beneficiary transfer history.");
  const executionIds = [...new Set((items || []).map((item) => item.execution_id))];
  const { data: executions, error: executionsError } = executionIds.length
    ? await admin.from("split_executions").select("id,user_id,execution_reference,execution_type,created_at").in("id", executionIds).eq("user_id", user.id)
    : { data: [], error: null };
  if (executionsError) throw new Error("Could not load beneficiary transfer history.");
  const userExecutions = new Map((executions || []).map((execution) => [execution.id, execution]));
  const history = (items || []).filter((item) => userExecutions.has(item.execution_id));

  return <>
    <PageHeading title={beneficiary.name} description="Beneficiary account details and transfer history." action={<Link href="/beneficiaries" className="btn-secondary"><ArrowLeft size={16} /> Beneficiaries</Link>} />
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <section className="surface space-y-4 p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-semibold">Bank account</h2>
          <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-xs capitalize text-emerald-300">{beneficiary.verification_status}</span>
        </div>
        <div><p className="text-xs text-muted">Verified account holder</p><p className="mt-1 font-medium">{beneficiary.account_name || beneficiary.name}</p></div>
        <div><p className="text-xs text-muted">Bank</p><p className="mt-1">{beneficiary.bank_name}</p></div>
        <div><p className="text-xs text-muted">Account number</p><p className="mt-1 font-mono">{beneficiary.account_number_masked}</p></div>
        <div><p className="text-xs text-muted">Category</p><p className="mt-1">{beneficiary.category}</p></div>
        {beneficiary.narration && <div><p className="text-xs text-muted">Payment narration</p><p className="mt-1">{beneficiary.narration}</p></div>}
        {!beneficiary.archived_at && <BeneficiaryArchiveButton beneficiaryId={id} />}
        {beneficiary.archived_at && <p className="text-sm text-muted">This beneficiary is archived.</p>}
      </section>
      <section className="surface p-6">
        <h2 className="font-semibold">Linked split rule</h2>
        {rule ? <Link href={`/rules/${rule.id}`} className="mt-3 block rounded-xl border border-line p-4 hover:border-sky-500/50"><p className="font-medium">{rule.name}</p><p className="mt-1 text-xs capitalize text-muted">{rule.status}</p></Link> : <p className="mt-3 text-sm text-muted">No split rule is linked to this beneficiary.</p>}
      </section>
    </div>
    <section className="surface mt-5 p-6">
      <h2 className="font-semibold">Transfer history</h2>
      {history.length ? <div className="mt-4 divide-y divide-line">{history.map((item) => {
        const execution = userExecutions.get(item.execution_id);
        return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="text-sm font-medium">{execution?.execution_type === "automatic" ? "Automatic split" : "Manual split"}</p><p className="mt-1 text-xs text-muted">{new Date(item.created_at).toLocaleString("en-NG")} · {execution?.execution_reference}</p></div>
          <div className="text-right"><p className="text-sm font-semibold">{formatNaira(String(item.requested_kobo))}</p><p className="mt-1 text-xs capitalize text-muted">{item.status}{item.reason ? ` · ${item.reason}` : ""}</p></div>
        </div>;
      })}</div> : <p className="mt-3 text-sm text-muted">No transfers have been made to this beneficiary.</p>}
    </section>
  </>;
}

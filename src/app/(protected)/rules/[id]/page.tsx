import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { RuleLifecycleControls } from "@/components/rule-lifecycle-controls";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";

type RouteContext = { params: Promise<{ id: string }> };
export default async function SplitRuleDetailPage(context: RouteContext) {
  const { id } = await context.params;
  const { supabase, user } = await requireUser();
  const { data: rule, error } = await supabase.from("split_rules")
    .select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status")
    .eq("id", id).eq("user_id", user.id).neq("status", "archived").maybeSingle();
  if (error) throw new Error("Could not load split rule.");
  if (!rule) notFound();

  const destinationTable = rule.destination_type === "wallet" ? "wallets" : "beneficiaries";
  const { data: destination, error: destinationError } = await supabase.from(destinationTable)
    .select("name")
    .eq("id", rule.destination_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (destinationError) throw new Error("Could not load the split rule destination.");

  const allocation = rule.allocation_method === "percentage"
    ? `${rule.allocation_value}% of confirmed salary`
    : `${formatNaira(String(rule.allocation_value))} fixed`;
  return <>
    <PageHeading title={rule.name} description="Review or update this split rule." action={<Link href="/rules" className="btn-secondary"><ArrowLeft size={16} /> Rules</Link>} />
    <section className="surface max-w-3xl space-y-5 p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><p className="text-xs text-muted">Destination</p><p className="mt-1 font-medium">{destination?.name || "Unavailable destination"}</p><p className="mt-1 text-xs capitalize text-muted">{rule.destination_type}</p></div>
        <div><p className="text-xs text-muted">Allocation</p><p className="mt-1 font-medium">{allocation}</p></div>
        <div><p className="text-xs text-muted">Priority</p><p className="mt-1">{rule.priority} (1 is highest)</p></div>
        <div><p className="text-xs text-muted">Status</p><p className="mt-1 capitalize">{rule.status}</p></div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href={`/rules/${id}/edit`} className="btn-secondary"><Pencil size={15} /> Edit rule</Link>
        <RuleLifecycleControls ruleId={id} status={rule.status} />
      </div>
    </section>
  </>;
}

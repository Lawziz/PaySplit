import { notFound } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { RuleForm } from "@/components/rule-form";
import { requireUser } from "@/lib/auth";

type RouteContext = { params: Promise<{ id: string }> };
type DestinationRelation = { name: string } | Array<{ name: string }> | null;

function relationName(value: DestinationRelation) {
  return Array.isArray(value) ? value[0]?.name : value?.name;
}

export default async function EditSplitRulePage(context: RouteContext) {
  const { id } = await context.params;
  const { supabase, user } = await requireUser();
  const { data: rule, error } = await supabase.from("split_rules")
    .select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status,wallets(name),beneficiaries(name)")
    .eq("id", id).eq("user_id", user.id).neq("status", "archived").maybeSingle();
  if (error) throw new Error("Could not load split rule for editing.");
  if (!rule) notFound();
  const destinationName = rule.destination_type === "wallet"
    ? relationName(rule.wallets as DestinationRelation)
    : relationName(rule.beneficiaries as DestinationRelation);
  return <>
    <PageHeading title="Edit split rule" description="Update the amount, percentage, or priority." />
    <RuleForm
      wallets={[]}
      beneficiaries={[]}
      destinationName={destinationName}
      rule={{
        id: rule.id,
        name: rule.name,
        destination_type: rule.destination_type,
        destination_id: rule.destination_id,
        allocation_method: rule.allocation_method,
        allocation_value: rule.allocation_value,
        priority: rule.priority,
      }}
    />
  </>;
}

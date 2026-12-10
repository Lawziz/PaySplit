import { notFound } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { RuleForm } from "@/components/rule-form";
import { requireUser } from "@/lib/auth";

type RouteContext = { params: Promise<{ id: string }> };

export default async function EditSplitRulePage(context: RouteContext) {
  const { id } = await context.params;
  const { supabase, user } = await requireUser();
  const { data: rule, error } = await supabase.from("split_rules")
    .select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status")
    .eq("id", id).eq("user_id", user.id).neq("status", "archived").maybeSingle();
  if (error) throw new Error("Could not load split rule for editing.");
  if (!rule) notFound();
  const destinationTable = rule.destination_type === "wallet" ? "wallets" : "beneficiaries";
  const { data: destination, error: destinationError } = await supabase.from(destinationTable)
    .select("name")
    .eq("id", rule.destination_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (destinationError) throw new Error("Could not load the split rule destination for editing.");
  return <>
    <PageHeading title="Edit split rule" description="Update the amount, percentage, or priority." />
    <RuleForm
      wallets={[]}
      beneficiaries={[]}
      destinationName={destination?.name}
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

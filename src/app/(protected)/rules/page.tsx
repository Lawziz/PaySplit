import Link from "next/link";
import { Plus, GitBranch } from "lucide-react";
import { PageHeading } from "@/components/page-heading";
import { SplitRunNow } from "@/components/split-run-now";
import { requireUser } from "@/lib/auth";
import { formatNaira } from "@/lib/money";

type RuleRow = {
  id: string;
  name: string;
  destination_type: "wallet" | "beneficiary";
  destination_id: string;
  allocation_method: "fixed" | "percentage";
  allocation_value: number | string;
  priority: number;
  status: string;
};

function toBasisPoints(value: number | string) {
  const raw = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return BigInt(0);
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0") || "0");
}

export default async function RulesPage() {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase.from("split_rules")
    .select("id,name,destination_type,destination_id,allocation_method,allocation_value,priority,status")
    .eq("user_id", user.id)
    .neq("status", "archived")
    .order("priority", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not load split rules.");
  const rules = (data || []) as RuleRow[];
  const walletIds = rules
    .filter((rule) => rule.destination_type === "wallet")
    .map((rule) => rule.destination_id);
  const beneficiaryIds = rules
    .filter((rule) => rule.destination_type === "beneficiary")
    .map((rule) => rule.destination_id);

  const walletNames = new Map<string, string>();
  if (walletIds.length) {
    const { data: wallets, error: walletsError } = await supabase.from("wallets")
      .select("id,name")
      .eq("user_id", user.id)
      .in("id", walletIds);
    if (walletsError) throw new Error("Could not load rule wallets.");
    for (const wallet of wallets || []) walletNames.set(wallet.id, wallet.name);
  }

  const beneficiaryNames = new Map<string, string>();
  if (beneficiaryIds.length) {
    const { data: beneficiaries, error: beneficiariesError } = await supabase.from("beneficiaries")
      .select("id,name")
      .eq("user_id", user.id)
      .in("id", beneficiaryIds);
    if (beneficiariesError) throw new Error("Could not load rule beneficiaries.");
    for (const beneficiary of beneficiaries || []) beneficiaryNames.set(beneficiary.id, beneficiary.name);
  }

  const activePercentageTotal = rules
    .filter((rule) => rule.status === "active" && rule.allocation_method === "percentage")
    .reduce((sum, rule) => sum + toBasisPoints(rule.allocation_value), BigInt(0));
  const overAllocated = activePercentageTotal > BigInt(10000);
  const activePercentageWhole = (activePercentageTotal / BigInt(100)).toString();
  const activePercentageFraction = String(activePercentageTotal % BigInt(100)).padStart(2, "0");

  return <>
    <PageHeading title="Split rules" description="Your instructions for allocating confirmed salary." action={<Link href="/rules/new" className="btn-primary"><Plus size={17} /> Create rule</Link>} />
    <SplitRunNow />
    {overAllocated && <p role="status" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">
      Active percentage rules total {activePercentageWhole}.{activePercentageFraction}%. Rules run in priority order, so later rules can be skipped when funds are insufficient.
    </p>}
    {rules.length ? <div className="surface mt-5 divide-y divide-line">{rules.map((rule) => <Link href={`/rules/${rule.id}`} key={rule.id} className="flex flex-col gap-2 p-5 hover:bg-white/5 sm:flex-row sm:items-center sm:justify-between">
      <div><div className="font-semibold">{rule.name}</div><div className="mt-1 text-xs text-muted">{rule.destination_type === "wallet" ? walletNames.get(rule.destination_id) || "Wallet" : beneficiaryNames.get(rule.destination_id) || "Beneficiary"} · Priority {rule.priority}</div></div>
      <div className="flex items-center gap-5"><div className="text-sm font-semibold">{rule.allocation_method === "percentage" ? `${rule.allocation_value}%` : formatNaira(String(rule.allocation_value))}</div><span className="rounded-full bg-slate-500/10 px-3 py-1 text-xs capitalize text-slate-300">{rule.status}</span></div>
    </Link>)}</div> : <div className="surface mt-5 py-16 text-center"><GitBranch className="mx-auto text-muted" size={34} /><h2 className="mt-4 text-lg font-semibold">No split rules yet</h2><p className="mt-2 text-sm text-muted">Create an instruction for a wallet or beneficiary. Rules only execute after eligible salary funds are confirmed.</p><Link href="/rules/new" className="btn-primary mt-5">Create your first rule</Link></div>}
  </>;
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { WalletForm } from "@/components/wallet-form";
import { requireUser } from "@/lib/auth";

type RouteContext = { params: Promise<{ id: string }> };

export default async function EditWalletPage(context: RouteContext) {
  const { id } = await context.params;
  const { supabase, user } = await requireUser();
  const { data: wallet, error } = await supabase.from("wallets")
    .select("id,name,category,description,target_kobo,status")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error("Could not load wallet for editing.");
  if (!wallet) notFound();
  return <>
    <PageHeading title="Edit wallet" description="Update the wallet name, goal, or category." />
    <WalletForm wallet={wallet} />
  </>;
}

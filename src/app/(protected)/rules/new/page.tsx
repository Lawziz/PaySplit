import { PageHeading } from "@/components/page-heading";
import { RuleForm } from "@/components/rule-form";
import { requireUser } from "@/lib/auth";
export default async function NewRulePage(){
 const {supabase,user}=await requireUser();
 const [{data:wallets},{data:beneficiaries}]=await Promise.all([
  supabase.from("wallets").select("id,name").eq("user_id",user.id).is("archived_at",null),
  supabase.from("beneficiaries").select("id,name").eq("user_id",user.id).is("archived_at",null)
 ]);
 return <><PageHeading title="Create split rule" description="Choose one destination, allocation method and priority."/><RuleForm wallets={wallets||[]} beneficiaries={beneficiaries||[]}/></>;
}
import { requireUser } from "@/lib/auth";
import { KycOnboarding } from "@/components/kyc/kyc-onboarding";

export default async function OnboardingPage() {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: latestVerification }] = await Promise.all([
    supabase.from("profiles").select("country,phone,kyc_status,expected_salary_day").eq("id", user.id).maybeSingle(),
    supabase.from("kyc_verifications").select("id,reference_id,identity_type,identifier_masked,identity_status,face_status,liveness_status,overall_status").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return <div className="space-y-4"><div className="mx-auto max-w-[520px]"><h1 className="text-xl font-semibold">Complete your profile</h1><p className="mt-1 text-sm text-slate-400">Verify your identity to unlock eligible PaySplit financial features.</p></div><KycOnboarding profile={profile} latestVerification={latestVerification} /></div>;
}

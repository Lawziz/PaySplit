import "server-only";
import type { ProviderUser } from "@/lib/providers/types";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export async function provisionSalaryAccount(
  userId: string,
  admin: AdminClient = createAdminClient(),
): Promise<void> {
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("first_name,last_name,phone,country,kyc_status")
    .eq("id", userId)
    .single();
  if (profileError || !profile) throw new Error("Could not load user details for salary account provisioning.");
  if (profile.kyc_status !== "approved") throw new Error("Salary account provisioning requires approved KYC.");

  const { data: existing, error: existingError } = await admin.from("salary_accounts")
    .select("id,status,account_number")
    .eq("user_id", userId)
    .maybeSingle();
  if (existingError) throw new Error("Could not check the existing salary account.");
  if (existing?.status === "active" && existing.account_number) return;

  const { error: provisioningError } = await admin.from("salary_accounts").upsert({
    user_id: userId,
    provider: "paystack",
    status: "provisioning",
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (provisioningError) throw new Error("Could not record salary account provisioning status.");

  const { data: authUser, error: authError } = await admin.auth.admin.getUserById(userId);
  if (authError) throw new Error("Could not load the user's verified email for salary account provisioning.");

  try {
    const account = await paystackAdapter.provisionVirtualAccount({
      id: userId,
      email: authUser.user?.email,
      firstName: profile.first_name,
      lastName: profile.last_name,
      phone: profile.phone,
      country: profile.country,
    } satisfies ProviderUser);
    const { error: saveError } = await admin.from("salary_accounts").upsert({
      user_id: userId,
      provider: account.providerReference.startsWith("sandbox_") ? "paystack_sandbox" : "paystack",
      provider_account_id: account.providerReference,
      provider_reference: account.providerReference,
      provider_customer_reference: account.customerReference || null,
      account_number: account.accountNumber,
      account_name: account.accountName,
      bank_name: account.bankName,
      status: account.status,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (saveError) throw new Error("Could not save salary account details.");
  } catch (error) {
    const { error: statusError } = await admin.from("salary_accounts")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    if (statusError) throw new Error("Salary account provisioning failed and its status could not be updated.");
    throw error;
  }
}

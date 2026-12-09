import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export class EligibilityError extends Error {
  readonly status = 403;

  constructor() {
    super("Complete identity verification before using this financial feature.");
    this.name = "EligibilityError";
  }
}

export async function requireApprovedKyc(userId: string): Promise<void> {
  const admin = createAdminClient();
  const { data: profile, error } = await admin.from("profiles").select("kyc_status").eq("id", userId).maybeSingle();
  if (error) throw new Error("Could not verify account eligibility.");
  if (profile?.kyc_status !== "approved") throw new EligibilityError();
}

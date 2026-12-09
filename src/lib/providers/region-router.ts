import "server-only";
import type { VerificationProvider } from "@/lib/providers/types";
import { dojahAdapter } from "@/lib/providers/kyc/dojah-adapter";

const internationalVerificationProvider: VerificationProvider = {
  async startKyc() {
    throw new Error("International identity verification is not configured for this region.");
  },
  async getStatus() {
    throw new Error("International identity verification is not configured for this region.");
  },
  async handleWebhook() {
    throw new Error("International identity verification is not configured for this region.");
  },
};

export function getVerificationProvider(country: string | null | undefined): VerificationProvider {
  const region = country?.trim().toLowerCase();
  return region === "ng" || region === "nigeria"
    ? dojahAdapter
    : internationalVerificationProvider;
}

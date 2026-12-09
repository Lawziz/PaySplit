import "server-only";
import type {
  VerificationProvider,
  VerificationResult,
  VerificationStartInput,
} from "@/lib/providers/types";
import { isDojahPassed, normalizeDojahVerificationResult } from "@/lib/kyc/dojah-verification";

export type IdentityKind = "bvn" | "nin";
export type DojahResult = { ok: boolean; pending: boolean; message: string; entity?: Record<string, unknown>; livenessVerified?: boolean };

function config() {
  const secret = process.env.DOJAH_SECRET_KEY;
  const appId = process.env.DOJAH_APP_ID;
  if (!secret || !appId) throw new Error("Identity verification is temporarily unavailable. Please try again later.");
  const isSandbox = process.env.DOJAH_ENVIRONMENT?.toLowerCase() === "sandbox";
  const base = process.env.DOJAH_BASE_URL || (isSandbox ? "https://sandbox.dojah.io" : "https://api.dojah.io");
  return { secret, appId, base };
}

function friendlyProviderError(status: number, body: unknown) {
  const errorBody = body as { message?: unknown; error?: unknown } | null;
  const providerMessage = String(errorBody?.message || errorBody?.error || "").toLowerCase();
  if (status === 400) return "Some details could not be accepted. Check the number and try again.";
  if (status === 401 || status === 403) return "Identity verification is temporarily unavailable. Please contact support if this continues.";
  if (status === 402) return "Identity verification is temporarily unavailable. Please try again later.";
  if (status === 404) return "We could not find a matching identity record. Check the number and try again.";
  if (status === 429) return "Too many attempts. Please wait a few minutes before trying again.";
  if (status >= 500 || status === 424) return "The identity service is temporarily unavailable. Your details have not been approved. Please try again shortly.";
  if (providerMessage.includes("not found")) return "We could not find a matching identity record. Check the number and try again.";
  return "We could not verify those details. Check the information or contact support.";
}

async function providerRequest(path: string, init?: RequestInit): Promise<Response> {
  const { secret, appId, base } = config();
  try {
    return await fetch(new URL(path, base), {
      ...init,
      headers: {
        Authorization: secret,
        AppId: appId,
        Accept: "application/json",
        ...init?.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error("We could not reach the identity verification service. Please try again.");
  }
}

export async function lookupIdentity(kind: IdentityKind, identifier: string): Promise<DojahResult> {
  const parameter = kind === "bvn" ? "bvn" : "nin";
  const url = new URL(kind === "bvn" ? "/api/v1/kyc/bvn" : "/api/v1/kyc/nin", config().base);
  url.searchParams.set(parameter, identifier);
  let response: Response;
  try {
    response = await providerRequest(`${url.pathname}${url.search}`);
  } catch (error) {
    return { ok: false, pending: true, message: error instanceof Error ? error.message : "We could not reach the verification service." };
  }
  const body: unknown = await response.json().catch(() => ({}));
  const result = body as { entity?: unknown; error?: unknown } | null;
  if (!response.ok || !result?.entity || typeof result.entity !== "object" || result.error === true) {
    return { ok: false, pending: false, message: friendlyProviderError(response.status, body) };
  }
  return { ok: true, pending: false, message: "Your identity details were matched successfully.", entity: result.entity as Record<string, unknown> };
}

export async function verifyFace(kind: IdentityKind, identifier: string, selfieBase64: string): Promise<DojahResult> {
  const endpoint = kind === "bvn" ? "/v1/kyc/bvn/verify" : "/api/v1/kyc/nin/verify";
  let response: Response;
  try {
    response = await providerRequest(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kind === "bvn" ? { bvn: identifier, selfie_image: selfieBase64 } : { nin: identifier, selfie_image: selfieBase64 }),
    });
  } catch (error) {
    return { ok: false, pending: true, message: error instanceof Error ? error.message : "We could not reach the face verification service." };
  }
  const body: unknown = await response.json().catch(() => ({}));
  const record = body as { entity?: unknown; data?: unknown; match?: unknown; verified?: unknown } | null;
  if (!response.ok) return { ok: false, pending: false, message: friendlyProviderError(response.status, body) };
  const entity = (record?.entity ?? record?.data ?? body) as Record<string, unknown>;
  const explicitMatch = entity?.match ?? entity?.is_match ?? entity?.verified ?? record?.match ?? record?.verified;
  const score = Number(entity?.confidence ?? entity?.match_score ?? entity?.score ?? NaN);
  if (explicitMatch === false || (!Number.isNaN(score) && score < Number(process.env.DOJAH_FACE_MATCH_MIN_SCORE || 80))) {
    return { ok: false, pending: false, message: "The selfie did not match the identity record closely enough. Improve the lighting, face the camera directly and try again." };
  }
  if (explicitMatch !== true && Number.isNaN(score)) {
    return { ok: false, pending: true, message: "Your selfie was received, but the provider did not return a final face-match decision. Your verification is pending review." };
  }
  const liveness = entity.liveness_verified ?? entity.liveness_passed ?? entity.active_liveness ?? entity.liveness;
  return {
    ok: true,
    pending: false,
    message: "Your selfie matches the identity record.",
    livenessVerified: isDojahPassed(liveness),
  };
}

export const dojahAdapter: VerificationProvider = {
  async startKyc(input: VerificationStartInput) {
    if (input.country.trim().toLowerCase() !== "ng" && input.country.trim().toLowerCase() !== "nigeria") {
      throw new Error("Dojah verification is available only for Nigeria.");
    }
    config();
    return { referenceId: input.referenceId, status: "in_progress" };
  },

  async getStatus(referenceId: string): Promise<VerificationResult> {
    const statusPath = process.env.DOJAH_ENVIRONMENT?.toLowerCase() === "sandbox"
      ? "/api/v1/kyc/verification"
      : process.env.DOJAH_STATUS_PATH || "/api/v1/kyc/verification";
    const url = new URL(statusPath, config().base);
    url.searchParams.set("reference_id", referenceId);
    const response = await providerRequest(`${url.pathname}${url.search}`);
    const body: unknown = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(friendlyProviderError(response.status, body));
    return normalizeDojahVerificationResult(referenceId, body);
  },

  async handleWebhook(rawBody: string) {
    return JSON.parse(rawBody) as unknown;
  },
};

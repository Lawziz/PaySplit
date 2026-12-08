export type IdentityKind = "bvn" | "nin";

type DojahResult = { ok: boolean; pending: boolean; message: string; entity?: Record<string, unknown> };

function config() {
  const secret = process.env.DOJAH_SECRET_KEY;
  const appId = process.env.DOJAH_APP_ID;
  if (!secret || !appId) throw new Error("Identity verification is temporarily unavailable. Please try again later.");
  const base = process.env.DOJAH_BASE_URL || (process.env.DOJAH_ENVIRONMENT === "sandbox" ? "https://sandbox.dojah.io" : "https://api.dojah.io");
  return { secret, appId, base };
}

function friendlyProviderError(status: number, body: any) {
  const providerMessage = String(body?.message || body?.error || "").toLowerCase();
  if (status === 400) return "Some details could not be accepted. Check the number and try again.";
  if (status === 401 || status === 403) return "Identity verification is temporarily unavailable. Please contact support if this continues.";
  if (status === 402) return "Identity verification is temporarily unavailable. Please try again later.";
  if (status === 404) return "We could not find a matching identity record. Check the number and try again.";
  if (status === 429) return "Too many attempts. Please wait a few minutes before trying again.";
  if (status >= 500 || status === 424) return "The identity service is temporarily unavailable. Your details have not been approved. Please try again shortly.";
  if (providerMessage.includes("not found")) return "We could not find a matching identity record. Check the number and try again.";
  return "We could not verify those details. Check the information or contact support.";
}

export async function lookupIdentity(kind: IdentityKind, identifier: string): Promise<DojahResult> {
  const { secret, appId, base } = config();
  const endpoint = kind === "bvn" ? "/api/v1/kyc/bvn" : "/api/v1/kyc/nin";
  const parameter = kind === "bvn" ? "bvn" : "nin";
  const url = new URL(endpoint, base);
  url.searchParams.set(parameter, identifier);
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", headers: { Authorization: secret, AppId: appId, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20000) });
  } catch {
    return { ok: false, pending: true, message: "We could not reach the verification service. Check your connection and try again." };
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) return { ok: false, pending: false, message: friendlyProviderError(response.status, body) };
  const entity = body?.entity;
  if (!entity || typeof entity !== "object" || body?.error === true) {
    return { ok: false, pending: false, message: friendlyProviderError(response.status, body) };
  }
  return { ok: true, pending: false, message: "Your identity details were matched successfully.", entity };
}

export async function verifyFace(kind: IdentityKind, identifier: string, selfieBase64: string): Promise<DojahResult> {
  const { secret, appId, base } = config();
  const endpoint = kind === "bvn" ? "/v1/kyc/bvn/verify" : "/api/v1/kyc/nin/verify";
  let response: Response;
  try {
    response = await fetch(new URL(endpoint, base), {
      method: "POST",
      headers: { Authorization: secret, AppId: appId, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(kind === "bvn" ? { bvn: identifier, selfie_image: selfieBase64 } : { nin: identifier, selfie_image: selfieBase64 }),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    return { ok: false, pending: true, message: "We could not reach the face verification service. Your verification is still incomplete; please try again." };
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) return { ok: false, pending: false, message: friendlyProviderError(response.status, body) };
  const entity = body?.entity ?? body?.data ?? body;
  const explicitMatch = entity?.match ?? entity?.is_match ?? entity?.verified ?? body?.match ?? body?.verified;
  const score = Number(entity?.confidence ?? entity?.match_score ?? entity?.score ?? NaN);
  if (explicitMatch === false || (!Number.isNaN(score) && score < Number(process.env.DOJAH_FACE_MATCH_MIN_SCORE || 80))) {
    return { ok: false, pending: false, message: "The selfie did not match the identity record closely enough. Improve the lighting, face the camera directly and try again." };
  }
  if (explicitMatch !== true && Number.isNaN(score)) {
    return { ok: false, pending: true, message: "Your selfie was received, but the provider did not return a final face-match decision. Your verification is pending review." };
  }
  return { ok: true, pending: false, message: "Your selfie matches the identity record." };
}

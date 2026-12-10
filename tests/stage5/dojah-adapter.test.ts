import { afterEach, describe, expect, it, vi } from "vitest";
import { dojahAdapter } from "../../src/lib/providers/kyc/dojah-adapter";

vi.mock("server-only", () => ({}));

const sandboxVerificationResponse = {
  status: true,
  reference_id: "sandbox-reference",
  verification_status: "Completed",
  data: {
    id: { status: true, message: "Successfully verified your id" },
    government_data: { status: true },
    selfie: { status: true, message: "Successfully validated your liveness" },
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Dojah Sandbox status sync", () => {
  it.each([
    { statusPath: "/api/v1/custom-status", expectedPath: "/api/v1/custom-status" },
    { statusPath: "", expectedPath: "/api/v1/kyc/verification" },
  ])("uses the configured status path or the Sandbox verification fallback", async ({ statusPath, expectedPath }) => {
    vi.stubEnv("DOJAH_ENVIRONMENT", "sandbox");
    vi.stubEnv("DOJAH_BASE_URL", "https://sandbox.dojah.io");
    vi.stubEnv("DOJAH_SECRET_KEY", "test-secret");
    vi.stubEnv("DOJAH_APP_ID", "test-app-id");
    vi.stubEnv("DOJAH_STATUS_PATH", statusPath);

    const requestedUrls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return new Response(JSON.stringify(sandboxVerificationResponse), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const result = await dojahAdapter.getStatus("sandbox-reference");
    const requestedUrl = new URL(requestedUrls[0]);

    expect(requestedUrl.origin).toBe("https://sandbox.dojah.io");
    expect(requestedUrl.pathname).toBe(expectedPath);
    expect(requestedUrl.searchParams.get("reference_id")).toBe("sandbox-reference");
    expect(result).toMatchObject({
      referenceId: "sandbox-reference",
      status: "approved",
      identityVerified: true,
      livenessVerified: true,
    });
  });
});

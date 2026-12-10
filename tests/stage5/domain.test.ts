import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertBalancedLedgerEntries, calculateLedgerBalance } from "../../src/lib/domain/ledger";
import { calculateSplit, type AllocationRule } from "../../src/lib/domain/split-engine";
import { assertExecutionTriggerAllowed } from "../../src/lib/domain/split-trigger";
import { nairaToKobo } from "../../src/lib/money";
import { normalizeDojahWidgetId } from "../../src/lib/kyc/dojah-widget";
import { normalizeDojahVerificationResult } from "../../src/lib/kyc/dojah-verification";
import { isValidPaystackSignature } from "../../src/lib/webhooks/paystack-signature";
import { shouldAcknowledgeDuplicateProviderEvent } from "../../src/lib/webhooks/provider-events";
import { parseBearerToken } from "../../src/lib/auth-bearer";

describe("Stage 5 money and provider invariants", () => {
  it("converts NGN text to exact safe integer kobo", () => {
    expect(nairaToKobo("125000.09")).toBe(12_500_009);
    expect(() => nairaToKobo("0.001")).toThrow();
    expect(() => nairaToKobo("90071992547409.92")).toThrow(/too large/);
  });

  it("parses only a well-formed bearer authorization token", () => {
    expect(parseBearerToken("Bearer mobile-access-token")).toBe("mobile-access-token");
    expect(parseBearerToken("bearer mobile-access-token")).toBe("mobile-access-token");
    expect(parseBearerToken("Basic mobile-access-token")).toBeNull();
    expect(parseBearerToken("Bearer token extra")).toBeNull();
    expect(parseBearerToken(null)).toBeNull();
  });

  it("does not allow expected-date scheduled runs to execute splits", () => {
    expect(() => assertExecutionTriggerAllowed("scheduled")).toThrow("Scheduled split runs are disabled");
    expect(() => assertExecutionTriggerAllowed("automatic")).not.toThrow();
  });

  it("keeps wallet-to-salary movements and failed transfer reversals balanced", () => {
    const walletToSalary = [
      { accountCode: "wallet:w1", accountType: "liability" as const, direction: "debit" as const, amountKobo: 2500 },
      { accountCode: "salary_account", accountType: "liability" as const, direction: "credit" as const, amountKobo: 2500 },
    ];
    assertBalancedLedgerEntries(walletToSalary, 2500);
    expect(calculateLedgerBalance("liability", [{ direction: "debit", amountKobo: 2500 }])).toBe(-2500);
    expect(calculateLedgerBalance("liability", [{ direction: "credit", amountKobo: 2500 }])).toBe(2500);

    const failedTransferReversal = [
      { accountCode: "clearing:outbound", accountType: "liability" as const, direction: "debit" as const, amountKobo: 1700 },
      { accountCode: "salary_account", accountType: "liability" as const, direction: "credit" as const, amountKobo: 1700 },
    ];
    expect(() => assertBalancedLedgerEntries(failedTransferReversal, 1700)).not.toThrow();
  });

  it("orders rules by priority and creation time, floors percentages, and continues after skips", () => {
    const rules: AllocationRule[] = [
      { id: "late", name: "Later", destinationId: "w2", destinationType: "wallet", method: "fixed", value: 900, priority: 2, createdAt: "2026-02-02", active: true },
      { id: "first", name: "First", destinationId: "w1", destinationType: "wallet", method: "percentage", value: "33.33", priority: 1, createdAt: "2026-02-01", active: true },
      { id: "second", name: "Second", destinationId: "w3", destinationType: "wallet", method: "fixed", value: 10, priority: 2, createdAt: "2026-02-01", active: true },
    ];
    const result = calculateSplit(101, rules);
    expect(result.allocations.map((item) => item.ruleId)).toEqual(["first", "second", "late"]);
    expect(result.allocations[0].requestedKobo).toBe(33);
    expect(result.allocations[2]).toMatchObject({ status: "skipped", requestedKobo: 900, availableKobo: 58 });
    expect(result.totalAllocatedKobo).toBe(43);
  });

  it("validates Paystack HMAC signatures and recognizes already completed duplicate events", () => {
    const body = JSON.stringify({ event: "charge.success", data: { reference: "ref-1" } });
    const signature = createHmac("sha512", "test-secret").update(body).digest("hex");
    expect(isValidPaystackSignature(body, signature, "test-secret")).toBe(true);
    expect(isValidPaystackSignature(body, signature, "wrong-secret")).toBe(false);
    expect(shouldAcknowledgeDuplicateProviderEvent("processed")).toBe(true);
    expect(shouldAcknowledgeDuplicateProviderEvent("ignored")).toBe(true);
    expect(shouldAcknowledgeDuplicateProviderEvent("failed")).toBe(false);
  });

  it("normalizes raw Dojah widget IDs and IDs embedded in widget URLs", () => {
    expect(normalizeDojahWidgetId("widget_abc123")).toBe("widget_abc123");
    expect(normalizeDojahWidgetId("https://widget.dojah.io/easyonboard/widget_abc123")).toBe("widget_abc123");
    expect(normalizeDojahWidgetId("https://widget.dojah.io/easyonboard?widget_id=widget_abc123")).toBe("widget_abc123");
  });

  it("normalizes Dojah Sandbox identity and active-liveness checks before approving", () => {
    const result = normalizeDojahVerificationResult("sandbox-reference", {
      entity: {
        identity_verification: { status: "success", identity_type: "bvn", bvn: "123 456 78901" },
        active_liveness: { result: "passed" },
      },
    });
    expect(result).toMatchObject({
      referenceId: "sandbox-reference",
      status: "approved",
      identityVerified: true,
      livenessVerified: true,
      identityType: "bvn",
      identifier: "12345678901",
    });
  });

  it("does not approve a passing identity result when liveness remains pending", () => {
    const result = normalizeDojahVerificationResult("pending-reference", {
      data: {
        identity_status: "verified",
        liveness_status: "pending_review",
      },
    });
    expect(result.status).toBe("pending_review");
    expect(result.identityVerified).toBe(true);
    expect(result.livenessVerified).toBe(false);
  });

  it("recognizes the explicit Sandbox passed flags for identity and active liveness", () => {
    const result = normalizeDojahVerificationResult("sandbox-reference", {
      data: {
        identity_check_passed: true,
        active_liveness_passed: true,
      },
    });
    expect(result.status).toBe("approved");
    expect(result.identityVerified).toBe(true);
    expect(result.livenessVerified).toBe(true);
  });
});

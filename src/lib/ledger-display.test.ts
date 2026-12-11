import { describe, expect, it } from "vitest";
import {
  formatLedgerAccountLabel,
  formatTransactionDate,
  formatTransactionReference,
  formatTransactionStatus,
  getTransactionAmountDirection,
  getTransactionStatusTone,
  shortenTransactionReference,
} from "@/lib/ledger-display";

describe("ledger display helpers", () => {
  it("uses explicit transaction types for signed amounts", () => {
    expect(getTransactionAmountDirection("salary_in")).toBe("credit");
    expect(getTransactionAmountDirection("wallet_allocation")).toBe("debit");
    expect(getTransactionAmountDirection("unclassified")).toBeNull();
  });

  it("uses green status styling only for successful transactions and red for declined", () => {
    expect(getTransactionStatusTone("successful")).toBe("success");
    expect(getTransactionStatusTone("declined")).toBe("declined");
    expect(getTransactionStatusTone("failed")).toBe("neutral");
  });

  it("shortens transaction-list references while retaining their full value elsewhere", () => {
    expect(shortenTransactionReference("reference-123")).toBe("referen...");
    expect(shortenTransactionReference("short")).toBe("short");
  });

  it("creates stable public references from the transaction ID and date", () => {
    const first = formatTransactionReference("a9c2a1", "2025-11-21T12:00:00.000Z");
    expect(first).toMatch(/^PAY-20251121-\d{4}$/);
    expect(formatTransactionReference("a9c2a1", "2025-11-21T12:00:00.000Z")).toBe(first);
    expect(formatTransactionReference("b7d3c4", "2025-11-21T12:00:00.000Z")).not.toBe(first);
  });

  it("formats transaction dates and statuses for the activity table", () => {
    expect(formatTransactionDate("2025-11-21T11:00:00.000Z")).toBe("Nov 21, 2025 | 12:00PM");
    expect(formatTransactionStatus("successful")).toBe("Success");
    expect(formatTransactionStatus("wallet_allocation")).toBe("Wallet Allocation");
  });

  it("replaces wallet account IDs with names and avoids showing unknown IDs", () => {
    const wallets = new Map([["wallet-id", "Travel fund"]]);
    expect(formatLedgerAccountLabel("wallet:wallet-id", wallets)).toBe("Travel fund");
    expect(formatLedgerAccountLabel("wallet:unlisted-id", wallets)).toBe("Wallet");
    expect(formatLedgerAccountLabel("salary_account", wallets)).toBe("Salary account");
  });
});

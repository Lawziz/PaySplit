import { describe, expect, it } from "vitest";
import { assertBalancedLedgerEntries, calculateLedgerBalance } from "./ledger";

describe("ledger balance invariants", () => {
  it("accepts only balanced integer-kobo postings", () => {
    expect(() => assertBalancedLedgerEntries([
      { accountCode: "funding:external", accountType: "asset", direction: "debit", amountKobo: 1500 },
      { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo: 1500 },
    ], 1500)).not.toThrow();
    expect(() => assertBalancedLedgerEntries([
      { accountCode: "funding:external", accountType: "asset", direction: "debit", amountKobo: 1500 },
      { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo: 1499 },
    ], 1500)).toThrow(/balance/);
    expect(() => assertBalancedLedgerEntries([
      { accountCode: "funding:external", accountType: "asset", direction: "debit", amountKobo: 1.5 },
      { accountCode: "salary_account", accountType: "liability", direction: "credit", amountKobo: 1.5 },
    ], 1.5)).toThrow(/integer/);
  });

  it("derives asset and liability balances from signed ledger entries", () => {
    const entries = [
      { direction: "debit" as const, amountKobo: 1000 },
      { direction: "credit" as const, amountKobo: 250 },
    ];
    expect(calculateLedgerBalance("asset", entries)).toBe(750);
    expect(calculateLedgerBalance("liability", entries)).toBe(-750);
  });
});

import { describe, expect, it } from "vitest";
import { createStatementPdf } from "./pdf";

describe("createStatementPdf", () => {
  it("creates a valid PDF document with a statement summary and xref table", () => {
    const pdf = createStatementPdf({
      fromDate: "2026-02-01",
      toDate: "2026-02-28",
      openingBalanceKobo: "1000",
      closingBalanceKobo: "1500",
      rows: [{
        createdAt: "2026-02-10T12:00:00Z",
        reference: "salary:abc",
        type: "salary_in",
        status: "successful",
        amountKobo: "500",
        balanceAfterKobo: "1500",
      }],
    });
    const content = Buffer.from(pdf).toString("ascii");
    expect(content.startsWith("%PDF-1.4")).toBe(true);
    expect(content).toContain("PaySplit Account Statement");
    expect(content).toContain("xref");
    expect(content.endsWith("%%EOF\n")).toBe(true);
  });
});

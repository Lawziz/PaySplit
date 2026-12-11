import { describe, expect, it } from "vitest";
import { buildReceiptSvg } from "@/lib/receipt-image";

describe("receipt image export", () => {
  it("renders a styled receipt with naira values and escaped user text", () => {
    const svg = buildReceiptSvg({
      reference: "ref-12345",
      type: "salary_in",
      description: "Salary & bonus",
      status: "successful",
      amountKobo: "123450",
      createdAt: "2026-12-11T00:00:00.000Z",
      provider: "Paystack",
      providerReference: "provider-ref-123",
      ledgerEntries: [
        { accountCode: "Salary account", direction: "credit", amountKobo: "123450" },
      ],
    });

    expect(svg).toContain("<svg");
    expect(svg).toContain("TRANSACTION RECEIPT");
    expect(svg).toContain("+₦1,234.50");
    expect(svg).toContain("Salary &amp; bonus");
    expect(svg).not.toContain("123450 kobo");
  });
});

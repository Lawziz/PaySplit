"use client";

type ReceiptData = {
  reference: string;
  type: string;
  description: string | null;
  status: string;
  amountKobo: string;
  createdAt: string;
  provider: string | null;
  providerReference: string | null;
  metadata: Record<string, unknown>;
  ledgerEntries: Array<{ accountCode: string; direction: string; amountKobo: string }>;
};

export function ReceiptActions({ receipt }: { receipt: ReceiptData }) {
  function downloadReceipt() {
    const text = [
      "PaySplit transaction receipt",
      `Reference: ${receipt.reference}`,
      `Type: ${receipt.type}`,
      `Description: ${receipt.description || "—"}`,
      `Status: ${receipt.status}`,
      `Amount: ${receipt.amountKobo} kobo`,
      `Created: ${receipt.createdAt}`,
      `Provider: ${receipt.provider || "—"}`,
      `Provider reference: ${receipt.providerReference || "—"}`,
      "",
      "Ledger entries:",
      ...receipt.ledgerEntries.map((entry) => `${entry.accountCode} ${entry.direction} ${entry.amountKobo} kobo`),
      "",
      "Audit metadata:",
      JSON.stringify(receipt.metadata, null, 2),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `paysplit-receipt-${receipt.reference.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return <div className="print:hidden flex flex-wrap gap-3">
    <button type="button" onClick={downloadReceipt} className="btn-secondary">Download receipt</button>
    <button type="button" onClick={() => window.print()} className="btn-primary">Print / Save as PDF</button>
  </div>;
}

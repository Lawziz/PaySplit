import { formatNaira } from "@/lib/money";
import { getTransactionAmountDirection, getTransactionStatusTone } from "@/lib/ledger-display";

export type ReceiptImageData = {
  reference: string;
  type: string;
  description: string | null;
  status: string;
  amountKobo: string;
  createdAt: string;
  provider: string | null;
  providerReference: string | null;
  ledgerEntries?: Array<{ accountCode: string; direction: string; amountKobo: string }>;
};

const INTERNAL_WALLET_TYPES = new Set(["wallet_allocation", "wallet_to_salary"]);

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&apos;",
  })[character] || character);
}

function wrapText(value: string, maxLength: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    let remaining = word;
    while (remaining.length > maxLength) {
      if (line) {
        lines.push(line);
        line = "";
      }
      lines.push(remaining.slice(0, maxLength));
      remaining = remaining.slice(maxLength);
    }
    if (line && `${line} ${remaining}`.length > maxLength) {
      lines.push(line);
      line = remaining;
    } else {
      line = line ? `${line} ${remaining}` : remaining;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ["—"];
}

export function buildReceiptSvg(receipt: ReceiptImageData): string {
  const content: string[] = [];
  let y = 390;

  function addField(label: string, value: string) {
    const lines = wrapText(value, 48);
    content.push(`<text x="112" y="${y}" fill="#64748b" font-size="17">${escapeXml(label)}</text>`);
    lines.forEach((line, index) => {
      content.push(`<text x="788" y="${y + index * 25}" fill="#0f172a" font-size="17" font-weight="600" text-anchor="end">${escapeXml(line)}</text>`);
    });
    y += Math.max(60, lines.length * 25 + 14);
  }

  const isInternalWalletMove = INTERNAL_WALLET_TYPES.has(receipt.type);
  const amountDirection = isInternalWalletMove ? null : getTransactionAmountDirection(receipt.type);
  const signedAmount = `${amountDirection ? (amountDirection === "credit" ? "+" : "-") : ""}${formatNaira(receipt.amountKobo)}`;
  const statusTone = getTransactionStatusTone(receipt.status);
  const statusFill = statusTone === "success" ? "#dcfce7" : statusTone === "declined" ? "#ffe4e6" : "#e2e8f0";
  const statusText = statusTone === "success" ? "#166534" : statusTone === "declined" ? "#9f1239" : "#334155";

  addField("Transaction", receipt.type.replaceAll("_", " "));
  addField("Description", receipt.description || "Financial transaction");
  addField("Reference", receipt.reference);
  addField("Date", new Date(receipt.createdAt).toLocaleString("en-NG"));
  addField("Provider", receipt.provider || "Internal ledger");
  if (receipt.providerReference) addField("Provider reference", receipt.providerReference);

  y += 20;
  content.push(`<line x1="112" y1="${y}" x2="788" y2="${y}" stroke="#e2e8f0"/>`);
  y += 38;

  const supportLines = wrapText(
    "For more information, please contact us: 070 100 2000, support@PaySplit.com",
    76,
  );
  supportLines.forEach((line, index) => {
    content.push(`<text x="112" y="${y + index * 22}" fill="#334155" font-size="15" font-weight="600">${escapeXml(line)}</text>`);
  });
  y += supportLines.length * 22 + 16;

  const disclaimerLines = wrapText(
    "Disclaimer: This receipt is generated electronically for record purposes and remains subject to standard PaySplit transaction verification, settlement confirmation, and fraud screening checks.",
    92,
  );
  disclaimerLines.forEach((line, index) => {
    content.push(`<text x="112" y="${y + index * 18}" fill="#64748b" font-size="12">${escapeXml(line)}</text>`);
  });
  y += disclaimerLines.length * 18;

  const height = y + 56;
  const statusLabel = receipt.status.replaceAll("_", " ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" viewBox="0 0 900 ${height}">
  <rect width="900" height="${height}" fill="#f1f5f9"/>
  <rect x="40" y="36" width="820" height="${height - 72}" rx="28" fill="#ffffff" stroke="#dbe4ee"/>
  <rect x="40" y="36" width="820" height="300" rx="28" fill="#073b58"/>
  <text x="112" y="112" fill="#ffffff" font-family="Arial, sans-serif" font-size="28" font-weight="700">PaySplit</text>
  <text x="112" y="151" fill="#cde8f4" font-family="Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2">TRANSACTION RECEIPT</text>
  <rect x="650" y="82" width="150" height="38" rx="19" fill="${statusFill}"/>
  <text x="725" y="107" fill="${statusText}" font-family="Arial, sans-serif" font-size="14" font-weight="700" text-anchor="middle">${escapeXml(statusLabel)}</text>
  <text x="112" y="208" fill="#cde8f4" font-family="Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="1.5">AMOUNT</text>
  <text x="112" y="273" fill="#ffffff" font-family="Arial, sans-serif" font-size="48" font-weight="700">${escapeXml(signedAmount)}</text>
  <g font-family="Arial, sans-serif">${content.join("")}</g>
</svg>`;
}
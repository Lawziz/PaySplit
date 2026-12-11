import type { LedgerDirection } from "@/lib/domain/ledger";

const creditTransactionTypes = new Set(["salary_in", "salary_received", "refund", "reversal", "wallet_to_salary"]);
const debitTransactionTypes = new Set(["wallet_allocation", "beneficiary_transfer", "fee"]);

export function getTransactionTypesForDirection(direction: LedgerDirection): string[] {
  return [...(direction === "credit" ? creditTransactionTypes : debitTransactionTypes)];
}

export function getTransactionAmountDirection(type: string): LedgerDirection | null {
  if (creditTransactionTypes.has(type)) return "credit";
  if (debitTransactionTypes.has(type)) return "debit";
  return null;
}

export function getTransactionStatusTone(status: string): "success" | "declined" | "neutral" {
  const normalizedStatus = status.trim().toLowerCase();
  if (normalizedStatus === "successful") return "success";
  if (normalizedStatus === "declined") return "declined";
  return "neutral";
}

export function formatTransactionReference(id: string, createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) throw new Error("Transaction date is invalid.");
  const datePart = date.toISOString().slice(0, 10).replaceAll("-", "");
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619) >>> 0;
  }
  return `PAY-${datePart}-${String(hash % 10_000).padStart(4, "0")}`;
}

export function formatTransactionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Transaction date is invalid.");
  const datePart = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Lagos",
  }).format(date).replace(" ", "");
  return `${datePart} | ${timePart}`;
}

export function formatTransactionStatus(status: string): string {
  const normalizedStatus = status.trim().toLowerCase();
  if (normalizedStatus === "successful") return "Success";
  return normalizedStatus.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function shortenTransactionReference(reference: string): string {
  return reference.length > 7 ? `${reference.slice(0, 7)}...` : reference;
}

export function formatLedgerAccountLabel(accountCode: string, walletNames: ReadonlyMap<string, string>): string {
  if (accountCode === "salary_account") return "Salary account";
  if (accountCode.startsWith("wallet:")) {
    return walletNames.get(accountCode.slice("wallet:".length)) || "Wallet";
  }
  if (accountCode === "clearing:outbound") return "Pending outbound";
  if (accountCode.startsWith("funding:")) return "External funding";
  if (accountCode.startsWith("beneficiary:")) return "Beneficiary transfer";
  return accountCode.split(":").map((part) => part.replaceAll("_", " ")).join(" · ");
}

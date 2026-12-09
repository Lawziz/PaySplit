import { nairaToKobo } from "@/lib/money";

export type SplitRuleMethod = "fixed" | "percentage";

export function parseSplitRuleValue(method: SplitRuleMethod, raw: string | number): number | string {
  const value = String(raw).trim();
  if (method === "fixed") {
    const amountKobo = nairaToKobo(value);
    if (amountKobo <= 0) throw new Error("Allocation value must be greater than zero.");
    return amountKobo;
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new Error("Enter a valid percentage with no more than two decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  const basisPoints = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0") || "0");
  if (basisPoints <= BigInt(0)) throw new Error("Allocation value must be greater than zero.");
  if (basisPoints > BigInt(10000)) throw new Error("Percentage cannot exceed 100.");
  return value;
}

export type AllocationRule = {
  id: string;
  name: string;
  destinationId: string;
  destinationType: "wallet" | "beneficiary";
  method: "fixed" | "percentage";
  value: number | string; // fixed = kobo; percentage = 0..100
  priority: number; // 1 is highest
  createdAt: string;
  active: boolean;
};

export type AllocationResult = {
  ruleId: string;
  requestedKobo: number;
  availableKobo: number;
  allocatedKobo: number;
  status: "allocated" | "skipped";
  reason?: "insufficient_funds";
};

export type SplitPreview = {
  originalSalaryKobo: number;
  totalAllocatedKobo: number;
  remainingKobo: number;
  status: "success" | "partially_completed" | "failed";
  allocations: AllocationResult[];
};

/**
 * Pure preview logic only. It does not move money or create ledger entries.
 * Percentage requests use the original salary amount; availability is checked
 * against the remaining amount after previous successful allocations.
 */
export function calculateSplit(
  originalSalaryKobo: number,
  rules: AllocationRule[],
  availableKobo = originalSalaryKobo
): SplitPreview {
  if (!Number.isSafeInteger(originalSalaryKobo) || originalSalaryKobo < 0) {
    throw new Error("Salary must be a non-negative integer number of kobo.");
  }
  if (!Number.isSafeInteger(availableKobo) || availableKobo < 0) {
    throw new Error("Available funds must be a non-negative integer number of kobo.");
  }

  const ordered = rules
    .filter((rule) => rule.active)
    .slice()
    .sort((a, b) => a.priority - b.priority ||
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  let remaining = availableKobo;
  let totalAllocated = 0;
  const allocations: AllocationResult[] = [];

  for (const rule of ordered) {
    const rawValue = String(rule.value);
    const validValue = rule.method === "fixed"
      ? /^\d+$/.test(rawValue)
      : /^\d+(?:\.\d{1,2})?$/.test(rawValue);
    if (!validValue) {
      throw new Error(`Invalid allocation value for rule ${rule.id}.`);
    }
    const [wholePart, fractionPart = ""] = rawValue.split(".");
    const valueMinor = rule.method === "percentage"
      ? BigInt(wholePart) * BigInt(100) + BigInt(fractionPart.padEnd(2, "0") || "0")
      : BigInt(wholePart);
    const requestedBig = rule.method === "percentage"
      ? BigInt(originalSalaryKobo) * valueMinor / BigInt(10000)
      : valueMinor;
    if (rule.method === "percentage" && valueMinor > BigInt(10000)) {
      throw new Error(`Percentage for rule ${rule.id} cannot exceed 100.`);
    }
    if (requestedBig > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error(`Requested allocation for rule ${rule.id} is too large.`);
    }
    const requested = Number(requestedBig);
    const available = remaining;

    if (requested <= available) {
      remaining -= requested;
      totalAllocated += requested;
      allocations.push({
        ruleId: rule.id, requestedKobo: requested, availableKobo: available,
        allocatedKobo: requested, status: "allocated"
      });
    } else {
      allocations.push({
        ruleId: rule.id, requestedKobo: requested, availableKobo: available,
        allocatedKobo: 0, status: "skipped", reason: "insufficient_funds"
      });
    }
  }

  const allocatedCount = allocations.filter((x) => x.status === "allocated").length;
  const skippedCount = allocations.filter((x) => x.status === "skipped").length;
  const status = skippedCount === 0 ? "success"
    : allocatedCount > 0 ? "partially_completed" : "failed";

  return {
    originalSalaryKobo, totalAllocatedKobo: totalAllocated,
    remainingKobo: remaining, status, allocations
  };
}
export type AllocationRule = {
  id: string;
  name: string;
  destinationId: string;
  destinationType: "wallet" | "beneficiary";
  method: "fixed" | "percentage";
  value: number; // fixed = kobo; percentage = 0..100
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
  status: "successful" | "partially_completed" | "failed";
  allocations: AllocationResult[];
};

/**
 * Pure preview logic only. It does not move money or create ledger entries.
 * Percentage requests use the original salary amount; availability is checked
 * against the remaining amount after previous successful allocations.
 */
export function calculateSplit(
  originalSalaryKobo: number,
  rules: AllocationRule[]
): SplitPreview {
  if (!Number.isSafeInteger(originalSalaryKobo) || originalSalaryKobo < 0) {
    throw new Error("Salary must be a non-negative integer number of kobo.");
  }

  const ordered = rules
    .filter((rule) => rule.active)
    .slice()
    .sort((a, b) => a.priority - b.priority ||
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  let remaining = originalSalaryKobo;
  let totalAllocated = 0;
  const allocations: AllocationResult[] = [];

  for (const rule of ordered) {
    if (!Number.isFinite(rule.value) || rule.value < 0) {
      throw new Error(`Invalid allocation value for rule ${rule.id}.`);
    }
    if (rule.method === "percentage" && rule.value > 100) {
      throw new Error(`Percentage for rule ${rule.id} cannot exceed 100.`);
    }

    const requested = rule.method === "percentage"
      ? Math.round(originalSalaryKobo * rule.value / 100)
      : Math.round(rule.value);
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
  const status = skippedCount === 0 ? "successful"
    : allocatedCount > 0 ? "partially_completed" : "failed";

  return {
    originalSalaryKobo, totalAllocatedKobo: totalAllocated,
    remainingKobo: remaining, status, allocations
  };
}
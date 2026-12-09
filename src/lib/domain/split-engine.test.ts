import { describe, expect, it } from "vitest";
import { calculateSplit, type AllocationRule } from "./split-engine";

const rules: AllocationRule[] = [
  { id: "p1", name: "Rent", destinationId: "w1", destinationType: "wallet",
    method: "fixed", value: 6000000, priority: 1, createdAt: "2026-01-01", active: true },
  { id: "p2", name: "Family", destinationId: "b1", destinationType: "beneficiary",
    method: "percentage", value: 20, priority: 2, createdAt: "2026-01-02", active: true },
  { id: "p3", name: "Savings", destinationId: "w2", destinationType: "wallet",
    method: "fixed", value: 5000000, priority: 3, createdAt: "2026-01-03", active: true }
];

describe("calculateSplit", () => {
  it("uses original salary as percentage base and remaining funds for availability", () => {
    const result = calculateSplit(10000000, rules);
    expect(result.allocations[1].requestedKobo).toBe(2000000);
    expect(result.allocations[2].status).toBe("skipped");
    expect(result.remainingKobo).toBe(2000000);
    expect(result.status).toBe("partially_completed");
  });

  it("skips a fixed rule in full and continues", () => {
    const result = calculateSplit(1000, [
      { ...rules[0], value: 1200 },
      { ...rules[1], value: 10, method: "fixed", priority: 2 }
    ]);
    expect(result.allocations[0].allocatedKobo).toBe(0);
    expect(result.allocations[1].allocatedKobo).toBe(10);
    expect(result.remainingKobo).toBe(990);
  });

  it("does not allocate inactive rules", () => {
    expect(calculateSplit(1000, [{ ...rules[0], active: false }]).allocations).toHaveLength(0);
  });

  it("rejects percentage values over 100", () => {
    expect(() => calculateSplit(1000, [{ ...rules[1], value: 101 }])).toThrow();
  });

  it("floors fractional percentage allocations to whole kobo", () => {
    const result = calculateSplit(101, [{ ...rules[1], value: "33.33" }]);
    expect(result.allocations[0].requestedKobo).toBe(33);
    expect(result.totalAllocatedKobo).toBe(33);
  });

  it("uses the original salary percentage base while checking current availability", () => {
    const result = calculateSplit(1000, [
      { ...rules[1], value: 40, priority: 1 },
      { ...rules[0], value: 150, priority: 2 },
    ], 500);
    expect(result.allocations[0].requestedKobo).toBe(400);
    expect(result.allocations[1]).toMatchObject({
      requestedKobo: 150,
      availableKobo: 100,
      allocatedKobo: 0,
      status: "skipped",
    });
    expect(result.remainingKobo).toBe(100);
  });

  it("rejects non-integer fixed kobo and percentages with excess precision", () => {
    expect(() => calculateSplit(1000, [{ ...rules[0], value: 1.5 }])).toThrow(/Invalid allocation value/);
    expect(() => calculateSplit(1000, [{ ...rules[1], value: "12.345" }])).toThrow(/Invalid allocation value/);
  });
});
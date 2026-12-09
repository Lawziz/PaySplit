import { describe, expect, it } from "vitest";
import { getLagosToday, isPayCycleDue, nextExpectedSalaryDate } from "./pay-cycle";

describe("Lagos pay-cycle dates", () => {
  it("clamps the due day to the last day of short months", () => {
    expect(isPayCycleDue(31, new Date("2025-02-28T12:00:00.000Z"))).toBe(true);
    expect(isPayCycleDue(31, new Date("2024-02-28T12:00:00.000Z"))).toBe(false);
    expect(isPayCycleDue(31, new Date("2024-02-29T12:00:00.000Z"))).toBe(true);
  });

  it("computes the next expected salary date in Africa/Lagos", () => {
    expect(nextExpectedSalaryDate(31, new Date("2025-02-20T12:00:00.000Z"))).toBe("2025-02-28");
    expect(nextExpectedSalaryDate(31, new Date("2025-02-28T12:00:00.000Z"))).toBe("2025-02-28");
    expect(getLagosToday(new Date("2025-02-28T23:30:00.000Z"))).toBe("2025-03-01");
  });
});

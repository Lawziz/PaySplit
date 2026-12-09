import { describe, expect, it } from "vitest";
import { parseSplitRuleValue } from "@/lib/domain/split-rule-input";

describe("parseSplitRuleValue", () => {
  it("converts fixed naira input to integer kobo", () => {
    expect(parseSplitRuleValue("fixed", "1250.35")).toBe(125035);
  });

  it("accepts percentage boundaries at two decimal places", () => {
    expect(parseSplitRuleValue("percentage", "0.01")).toBe("0.01");
    expect(parseSplitRuleValue("percentage", "100")).toBe("100");
  });

  it("rejects percentages above 100 and invalid precision", () => {
    expect(() => parseSplitRuleValue("percentage", "100.01")).toThrow("cannot exceed 100");
    expect(() => parseSplitRuleValue("percentage", "0.001")).toThrow("two decimal places");
  });
});

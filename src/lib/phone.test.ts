import { describe, expect, it } from "vitest";
import { normalizeCountryCode, normalizeProfilePhone } from "./phone";

describe("Nigerian profile phone normalization", () => {
  it.each([
    ["706 892 4815", "+2347068924815"],
    ["7068924815", "+2347068924815"],
    ["07068924815", "+2347068924815"],
    ["+2347068924815", "+2347068924815"],
    ["+234 706 892 4815", "+2347068924815"],
  ])("normalizes %s to E.164", (input, expected) => {
    expect(normalizeProfilePhone("NG", input)).toBe(expected);
  });

  it("accepts Nigeria as a country alias", () => {
    expect(normalizeCountryCode("Nigeria")).toBe("NG");
    expect(normalizeProfilePhone("Nigeria", "706 892 4815")).toBe("+2347068924815");
  });

  it("rejects malformed Nigerian numbers", () => {
    expect(() => normalizeProfilePhone("NG", "12345")).toThrow("valid Nigerian mobile number");
  });
});

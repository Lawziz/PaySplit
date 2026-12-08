import { beforeEach, describe, expect, it } from "vitest";
import { decryptKycIdentifier, encryptKycIdentifier, maskIdentifier } from "@/lib/kyc/crypto";

beforeEach(() => {
  process.env.PII_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});

describe("KYC identifier protection", () => {
  it("encrypts and decrypts identifiers without storing plaintext", () => {
    const encrypted = encryptKycIdentifier("22222222222");
    expect(encrypted).not.toContain("22222222222");
    expect(decryptKycIdentifier(encrypted)).toBe("22222222222");
  });
  it("masks the identifier except its final four digits", () => {
    expect(maskIdentifier("22222222222")).toBe("•••••••2222");
  });
});

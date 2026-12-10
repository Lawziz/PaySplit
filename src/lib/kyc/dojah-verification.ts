import type { VerificationResult, VerificationStatus } from "@/lib/providers/types";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function recordsFor(root: JsonRecord): JsonRecord[] {
  const data = record(root.data);
  const entity = record(root.entity);
  const result = record(root.result);
  return [
    root,
    data,
    entity,
    record(data.entity),
    record(entity.data),
    result,
    record(data.result),
    record(entity.result),
    record(root.verification),
    record(data.verification),
    record(entity.verification),
    record(root.checks),
    record(data.checks),
    record(entity.checks),
    record(root.results),
    record(data.results),
    record(entity.results),
  ];
}

function firstValue(records: JsonRecord[], keys: string[]): unknown {
  for (const key of keys) {
    for (const source of records) {
      if (source[key] !== undefined && source[key] !== null) return source[key];
    }
  }
  return undefined;
}

function nestedStatus(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const item = record(value);
  if (item.verified === false || item.passed === false || item.success === false || item.match === false) return "failed";
  return item.verified ?? item.passed ?? item.success ?? item.status ?? item.result ?? item.state ?? item.match;
}

export function isDojahPassed(value: unknown): boolean {
  if (value === true) return true;
  const status = nestedStatus(value);
  if (status !== undefined && status !== value) return isDojahPassed(status);
  if (typeof status !== "string") return false;
  return ["pass", "passed", "success", "successful", "approved", "verified", "complete", "completed"].includes(
    status.trim().toLowerCase().replace(/[\s-]+/g, "_"),
  );
}

function isDojahRejected(value: unknown): boolean {
  const status = nestedStatus(value);
  if (status !== undefined && status !== value) return isDojahRejected(status);
  return typeof status === "string"
    && ["failed", "rejected", "mismatch", "declined", "failure"].includes(status.trim().toLowerCase().replace(/[\s-]+/g, "_"));
}

function statusFrom(value: unknown): string {
  const status = nestedStatus(value);
  return typeof status === "string" ? status.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
}

function verificationStatus(
  identityVerified: boolean,
  livenessVerified: boolean,
  identityValue: unknown,
  livenessValue: unknown,
  overallValue: unknown,
): VerificationStatus {
  if (identityVerified && livenessVerified) return "approved";
  const overall = statusFrom(overallValue);
  const checkStatuses = [statusFrom(identityValue), statusFrom(livenessValue)];
  if (isDojahRejected(identityValue) || isDojahRejected(livenessValue)
    || ["rejected", "failed", "declined", "mismatch"].includes(overall)) return "rejected";
  if (["action_required", "requires_action"].includes(overall)
    || checkStatuses.some((status) => ["action_required", "requires_action"].includes(status))) return "action_required";
  if (["reverification_required", "reverify"].includes(overall)
    || checkStatuses.some((status) => ["reverification_required", "reverify"].includes(status))) return "reverification_required";
  if (["pending_review", "review", "under_review"].includes(overall)
    || checkStatuses.some((status) => ["pending_review", "review", "under_review"].includes(status))) return "pending_review";
  if (["not_started", "not_found"].includes(overall)) return "not_started";
  return "in_progress";
}

function identityRecord(records: JsonRecord[]): JsonRecord {
  for (const key of ["identity_data", "identity", "identity_check", "identity_verification", "identity_result", "verification_data"]) {
    for (const source of records) {
      const candidate = record(source[key]);
      if (Object.keys(candidate).length > 0) return candidate;
    }
  }
  return {};
}

function easyOnboardCheckRecords(root: JsonRecord, check: string): JsonRecord[] {
  const data = record(root.data);
  const entityData = record(record(root.entity).data);
  return [record(data[check]), record(entityData[check])];
}

export function normalizeDojahVerificationResult(referenceId: string, body: unknown): VerificationResult {
  const root = record(body);
  const records = recordsFor(root);
  const identityValue = firstValue(records, [
    "identity_verified", "identity_passed", "identity_check_passed", "bvn_verified", "nin_verified",
    "identity_verification_status", "identity_check_status", "identity_status", "identity_check",
    "identity_verification", "identity_result", "bvn_verification", "nin_verification", "identity",
  ]) ?? firstValue([
    ...easyOnboardCheckRecords(root, "id"),
    ...easyOnboardCheckRecords(root, "government_data"),
  ], ["status"]);
  const livenessValue = firstValue(records, [
    "liveness_verified", "liveness_passed", "liveness_check_passed", "active_liveness_passed",
    "active_liveness_status", "liveness_verification_status", "liveness_check_status", "liveness_status",
    "active_liveness", "liveness_check", "liveness_verification", "liveness_result", "selfie_liveness", "liveness",
  ]) ?? firstValue(easyOnboardCheckRecords(root, "selfie"), ["status"]);
  const overallValue = firstValue(records, ["overall_status", "verification_status", "verification_result", "status", "state"]);
  const identityVerified = isDojahPassed(identityValue);
  const livenessVerified = isDojahPassed(livenessValue);
  const status = verificationStatus(identityVerified, livenessVerified, identityValue, livenessValue, overallValue);

  const identity = identityRecord(records);
  const identityTypeValue = firstValue([identity, ...records], ["identity_type", "identityType", "document_type"]);
  const identityType = typeof identityTypeValue === "string" ? identityTypeValue.toLowerCase() : "";
  const identifier = firstValue([identity, ...records], ["bvn", "nin", "identifier"]);
  const explicitType = identityType === "bvn" || identityType === "nin" ? identityType : undefined;
  const inferredType = explicitType || (typeof identity.bvn === "string" ? "bvn" : typeof identity.nin === "string" ? "nin" : undefined);
  const safeIdentifier = typeof identifier === "string" ? identifier.replace(/\s|-/g, "") : undefined;
  const failureValue = firstValue(records, ["failure_code", "failureCode", "error_code"]);

  return {
    referenceId,
    status,
    identityVerified,
    livenessVerified,
    ...(inferredType ? { identityType: inferredType } : {}),
    ...(safeIdentifier ? { identifier: safeIdentifier } : {}),
    ...(typeof failureValue === "string" ? { failureCode: failureValue } : {}),
  };
}

import { z } from "zod";
import { apiUser } from "@/app/api/_utils";
import { provisionSalaryAccount } from "@/lib/domain/salary-account";
import { encryptKycIdentifier, maskIdentifier } from "@/lib/kyc/crypto";
import { dojahAdapter } from "@/lib/providers/kyc/dojah-adapter";
import { createAdminClient } from "@/lib/supabase/admin";
import { publishUserNotification } from "@/lib/notifications/service";

const requestSchema = z.object({
  referenceId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;

  const parsed = requestSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Invalid verification reference." }, { status: 400 });

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return Response.json({ error: "Verification sync is temporarily unavailable." }, { status: 503 });
  }

  let verificationQuery = admin.from("kyc_verifications")
    .select("id,user_id,reference_id,provider_reference,identity_type,identity_status,face_status,liveness_status,overall_status")
    .eq("user_id", auth.user.id);
  verificationQuery = parsed.data.referenceId
    ? verificationQuery.eq("reference_id", parsed.data.referenceId)
    : verificationQuery.not("reference_id", "is", null).order("created_at", { ascending: false }).limit(1);
  const { data: verification, error: verificationError } = await verificationQuery.maybeSingle();
  if (verificationError) return Response.json({ error: "Could not load the verification session." }, { status: 500 });
  if (!verification) return Response.json({ error: "Verification session not found." }, { status: 404 });

  const referenceId = verification.reference_id || verification.provider_reference;
  if (!referenceId) return Response.json({ error: "Verification session has no provider reference." }, { status: 409 });

  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("kyc_status")
    .eq("id", auth.user.id)
    .single();
  if (profileError || !profile) return Response.json({ error: "Could not load account verification status." }, { status: 500 });

  if (profile.kyc_status === "approved") {
    try {
      await provisionSalaryAccount(auth.user.id, admin);
    } catch {
      return Response.json({ error: "KYC is approved, but salary account provisioning could not be completed. Retry sync." }, { status: 503 });
    }
    const { data: salaryAccount, error: salaryAccountError } = await admin.from("salary_accounts")
      .select("status")
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (salaryAccountError) return Response.json({ error: "Could not load salary account provisioning status." }, { status: 500 });
    return Response.json({
      status: "approved",
      verificationId: verification.id,
      salary_account_status: salaryAccount?.status || null,
    });
  }

  let result;
  try {
    result = await dojahAdapter.getStatus(referenceId);
  } catch (error) {
    return Response.json({
      error: error instanceof Error ? error.message : "Dojah verification status is temporarily unavailable.",
    }, { status: 503 });
  }

  const overallStatus = result.identityVerified && result.livenessVerified
    ? "approved"
    : result.status === "approved"
      ? "pending_review"
      : result.status;
  const identityType = result.identityType || verification.identity_type;
  const identifier = result.identifier?.replace(/\s|-/g, "");
  let encryptedIdentifier: string | null = null;
  let maskedIdentifier: string | null = null;
  if (identifier) {
    if (!/^\d{11}$/.test(identifier) || (identityType !== "bvn" && identityType !== "nin")) {
      return Response.json({ error: "Dojah returned an invalid identity result." }, { status: 502 });
    }
    try {
      encryptedIdentifier = encryptKycIdentifier(identifier);
      maskedIdentifier = maskIdentifier(identifier);
    } catch {
      return Response.json({ error: "Secure identity storage is not configured." }, { status: 503 });
    }
  }

  const identityStatus = result.identityVerified ? "verified" : overallStatus === "rejected" ? "failed" : "pending";
  const faceStatus = result.livenessVerified ? "verified" : overallStatus === "rejected" ? "failed" : "pending";
  const now = new Date().toISOString();
  const verificationChanged = verification.overall_status !== overallStatus
    || verification.identity_status !== identityStatus
    || verification.face_status !== faceStatus
    || verification.liveness_status !== faceStatus;
  const { error: updateError } = await admin.from("kyc_verifications").update({
    ...(identityType ? { identity_type: identityType } : {}),
    ...(encryptedIdentifier ? { identifier_ciphertext: encryptedIdentifier, identifier_masked: maskedIdentifier } : {}),
    identity_status: identityStatus,
    face_status: faceStatus,
    liveness_status: faceStatus,
    overall_status: overallStatus,
    failure_code: overallStatus === "approved" ? null : result.failureCode || null,
    failure_message: null,
    updated_at: now,
  }).eq("id", verification.id).eq("user_id", auth.user.id);
  if (updateError) return Response.json({ error: "Could not save the provider verification result." }, { status: 500 });

  const { error: profileUpdateError } = await admin.from("profiles")
    .update({ kyc_status: overallStatus, updated_at: now })
    .eq("id", auth.user.id);
  if (profileUpdateError) return Response.json({ error: "Verification was saved, but account status could not be updated." }, { status: 500 });

  if (verificationChanged) {
    const { error: kycAuditError } = await admin.from("kyc_audit_events").insert({
      user_id: auth.user.id,
      verification_id: verification.id,
      event_type: "provider_sync",
      status: overallStatus,
      detail_code: overallStatus === "approved" ? "DOJAH_IDENTITY_AND_LIVENESS_CONFIRMED" : "DOJAH_STATUS_SYNCED",
    });
    if (kycAuditError) return Response.json({ error: "Could not record the verification sync event." }, { status: 500 });
  }

  if (overallStatus === "approved") {
    const { error: approvalAuditError } = await admin.from("admin_audit_logs").insert({
      admin_user_id: null,
      actor_type: "system",
      action: "kyc_approved",
      target_type: "profile",
      target_id: auth.user.id,
      metadata: { verification_id: verification.id, provider: "dojah", reference_id: referenceId, source: "sandbox_sync" },
      event_reference: `kyc-sync:${verification.id}:approved`,
    });
    if (approvalAuditError && approvalAuditError.code !== "23505") {
      return Response.json({ error: "KYC was approved, but its audit event could not be recorded." }, { status: 500 });
    }
    try {
      await provisionSalaryAccount(auth.user.id, admin);
    } catch {
      return Response.json({ error: "KYC is approved, but salary account provisioning could not be completed. Retry sync." }, { status: 503 });
    }
  }

  if (profile.kyc_status !== overallStatus && (overallStatus === "approved" || overallStatus === "rejected")) {
    const approved = overallStatus === "approved";
    try {
      await publishUserNotification({
        userId: auth.user.id,
        eventKey: `kyc:${verification.id}:${overallStatus}`,
        title: approved ? "Identity verification approved" : "Identity verification rejected",
        body: approved
          ? "Your identity and liveness checks are approved. Your PaySplit account is ready for eligible financial actions."
          : "Your identity verification was not approved. Review the onboarding guidance and safely retry if the option is available.",
        subject: approved ? "Your PaySplit verification is approved" : "PaySplit verification update",
        metadata: { verification_id: verification.id, status: overallStatus, provider: "dojah", source: "sandbox_sync" },
      });
    } catch {
      return Response.json({ error: "Verification was updated, but its notification could not be saved." }, { status: 500 });
    }
  }

  return Response.json({
    status: overallStatus,
    verification: {
      id: verification.id,
      reference_id: referenceId,
      identity_type: identityType,
      identifier_masked: maskedIdentifier,
      identity_status: identityStatus,
      face_status: faceStatus,
      liveness_status: faceStatus,
      overall_status: overallStatus,
    },
    salary_account_status: overallStatus === "approved" ? "active" : null,
  });
}

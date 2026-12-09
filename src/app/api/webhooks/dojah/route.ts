import { createHmac, timingSafeEqual } from "node:crypto";
import { encryptKycIdentifier, maskIdentifier } from "@/lib/kyc/crypto";
import { dojahAdapter } from "@/lib/providers/kyc/dojah-adapter";
import { paystackAdapter } from "@/lib/providers/payments/paystack-adapter";
import { createAdminClient } from "@/lib/supabase/admin";
import { publishUserNotification } from "@/lib/notifications/service";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function nested(root: JsonRecord, key: string): JsonRecord {
  return record(root[key]);
}

function validSignature(rawBody: string, signature: string, secret: string): boolean {
  const cleaned = signature.replace(/^sha256=/i, "").trim();
  const expectedHex = createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBase64 = createHmac("sha256", secret).update(rawBody).digest("base64");
  return [expectedHex, expectedBase64].some((expected) => {
    const received = Buffer.from(cleaned);
    const candidate = Buffer.from(expected);
    return received.length === candidate.length && timingSafeEqual(received, candidate);
  });
}

function accountStatus(status: string): "not_started" | "approved" | "pending_review" | "action_required" | "rejected" | "reverification_required" | "in_progress" {
  if (status === "not_started") return "not_started";
  if (status === "approved") return "approved";
  if (status === "rejected") return "rejected";
  if (status === "action_required") return "action_required";
  if (status === "pending_review") return "pending_review";
  if (status === "reverification_required") return "reverification_required";
  return "in_progress";
}

async function provisionSalaryAccount(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const { data: existing, error: existingError } = await admin.from("salary_accounts")
    .select("id,status,account_number")
    .eq("user_id", userId)
    .maybeSingle();
  if (existingError) throw new Error("Could not check the existing salary account.");
  if (existing?.status === "active" && existing.account_number) return;

  const { error: provisioningError } = await admin.from("salary_accounts").upsert({
    user_id: userId,
    provider: "paystack",
    status: "provisioning",
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (provisioningError) throw new Error("Could not record salary account provisioning status.");

  const [{ data: profile, error: profileError }, { data: authUser, error: authError }] = await Promise.all([
    admin.from("profiles").select("first_name,last_name,phone,country").eq("id", userId).single(),
    admin.auth.admin.getUserById(userId),
  ]);
  if (profileError || authError || !profile) throw new Error("Could not load user details for salary account provisioning.");

  try {
    const account = await paystackAdapter.provisionVirtualAccount({
      id: userId,
      email: authUser.user?.email,
      firstName: profile.first_name,
      lastName: profile.last_name,
      phone: profile.phone,
      country: profile.country,
    });
    const { error: saveError } = await admin.from("salary_accounts").upsert({
      user_id: userId,
      provider: account.providerReference.startsWith("sandbox_") ? "paystack_sandbox" : "paystack",
      provider_account_id: account.providerReference,
      provider_reference: account.providerReference,
      provider_customer_reference: account.customerReference || null,
      account_number: account.accountNumber,
      account_name: account.accountName,
      bank_name: account.bankName,
      status: account.status,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (saveError) throw new Error("Could not save salary account details.");
  } catch (error) {
    await admin.from("salary_accounts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("user_id", userId);
    throw error;
  }
}

export async function POST(request: Request) {
  const secret = process.env.DOJAH_SECRET_KEY;
  if (!secret) return Response.json({ error: "Webhook is not configured." }, { status: 503 });

  const rawBody = await request.text();
  const signature = request.headers.get("x-dojah-signature")
    || request.headers.get("x-signature")
    || request.headers.get("x-webhook-signature");
  if (!signature || !validSignature(rawBody, signature, secret)) {
    return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: unknown;
  try {
    event = await dojahAdapter.handleWebhook(rawBody, request.headers);
  } catch {
    return Response.json({ error: "Invalid webhook payload." }, { status: 400 });
  }
  const root = record(event);
  const data = nested(root, "data");
  const entity = nested(data, "entity");
  const referenceId = String(
    root.reference_id || root.referenceId || root.reference
    || data.reference_id || data.referenceId || data.reference
    || entity.reference_id || entity.referenceId || "",
  ).trim();
  if (!referenceId || referenceId.length > 200) {
    return Response.json({ error: "Webhook reference is missing." }, { status: 400 });
  }
  if (!/^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(referenceId)) {
    return Response.json({ error: "Invalid webhook reference." }, { status: 400 });
  }
  const eventType = String(root.event || root.event_type || root.type || "verification.updated").slice(0, 100);
  const eventStatus = String(root.status || data.status || nested(data, "verification").status || "");
  const providerEventId = String(root.event_id || root.id || data.event_id || data.id || `${referenceId}:${eventType}:${eventStatus}`).slice(0, 200);

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return Response.json({ error: "Webhook processing is temporarily unavailable." }, { status: 503 });
  }
  const sanitizedPayload = { reference_id: referenceId, event_id: providerEventId, event_type: eventType };
  const { data: inserted, error: insertError } = await admin.from("provider_events").insert({
    provider: "dojah",
    provider_event_id: providerEventId,
    event_type: eventType,
    signature_verified: true,
    processing_status: "received",
    payload: sanitizedPayload,
  }).select("id").maybeSingle();

  let providerEventRowId = inserted?.id as string | undefined;
  if (insertError?.code === "23505") {
    const { data: prior, error: priorError } = await admin.from("provider_events")
      .select("id,processing_status")
      .eq("provider", "dojah")
      .eq("provider_event_id", providerEventId)
      .maybeSingle();
    if (priorError || !prior) return Response.json({ error: "Could not check webhook event status." }, { status: 500 });
    if (prior.processing_status === "processed") return Response.json({ received: true, duplicate: true });
    providerEventRowId = prior.id;
  } else if (insertError || !providerEventRowId) {
    return Response.json({ error: "Could not record webhook event." }, { status: 500 });
  }

  const claimTime = new Date();
  const { data: claim, error: claimError } = await admin.from("provider_events").update({
    processing_status: "processing",
    processing_started_at: claimTime.toISOString(),
    processed_at: null,
  }).eq("id", providerEventRowId)
    .in("processing_status", ["received", "failed"])
    .select("id")
    .maybeSingle();
  if (claimError) return Response.json({ error: "Could not claim webhook event processing." }, { status: 500 });
  let eventClaimed = Boolean(claim);
  if (!eventClaimed) {
    const staleBefore = new Date(claimTime.getTime() - 5 * 60_000).toISOString();
    const { data: staleClaim, error: staleClaimError } = await admin.from("provider_events").update({
      processing_started_at: claimTime.toISOString(),
      processed_at: null,
    }).eq("id", providerEventRowId)
      .eq("processing_status", "processing")
      .lt("processing_started_at", staleBefore)
      .select("id")
      .maybeSingle();
    if (staleClaimError) return Response.json({ error: "Could not claim webhook event processing." }, { status: 500 });
    eventClaimed = Boolean(staleClaim);
  }
  if (!eventClaimed) return Response.json({ received: true, duplicate: true });

  try {
    let { data: verification, error: verificationError } = await admin.from("kyc_verifications")
      .select("id,user_id,identity_type")
      .eq("reference_id", referenceId)
      .maybeSingle();
    if (!verification && !verificationError) {
      const byProviderReference = await admin.from("kyc_verifications")
        .select("id,user_id,identity_type")
        .eq("provider_reference", referenceId)
        .maybeSingle();
      verification = byProviderReference.data;
      verificationError = byProviderReference.error;
    }
    if (verificationError || !verification) throw new Error("Verification reference was not found.");
    const { data: currentProfile, error: currentProfileError } = await admin.from("profiles")
      .select("kyc_status")
      .eq("id", verification.user_id)
      .single();
    if (currentProfileError || !currentProfile) throw new Error("Could not load account verification status.");

    const result = await dojahAdapter.getStatus(referenceId);
    const overallStatus = result.identityVerified && result.livenessVerified
      ? "approved"
      : result.status === "approved"
        ? "pending_review"
        : accountStatus(result.status);
    const now = new Date().toISOString();
    const identityType = result.identityType || verification.identity_type;
    const identifier = result.identifier?.replace(/\s|-/g, "");
    let identifierCiphertext: string | null = null;
    let identifierMasked: string | null = null;
    if (identifier && (identityType === "bvn" || identityType === "nin")) {
      if (!/^\d{11}$/.test(identifier)) throw new Error("Provider returned an invalid identity identifier.");
      identifierCiphertext = encryptKycIdentifier(identifier);
      identifierMasked = maskIdentifier(identifier);
    }

    const { error: updateError } = await admin.from("kyc_verifications").update({
      ...(identityType ? { identity_type: identityType } : {}),
      ...(identifierCiphertext ? { identifier_ciphertext: identifierCiphertext, identifier_masked: identifierMasked } : {}),
      identity_status: result.identityVerified ? "verified" : overallStatus === "rejected" ? "failed" : "pending",
      face_status: result.livenessVerified ? "verified" : overallStatus === "rejected" ? "failed" : "pending",
      liveness_status: result.livenessVerified ? "verified" : overallStatus === "rejected" ? "failed" : "pending",
      overall_status: overallStatus,
      failure_code: overallStatus === "approved" ? null : result.failureCode || null,
      failure_message: null,
      updated_at: now,
    }).eq("id", verification.id);
    if (updateError) throw new Error("Could not update verification status.");

    const { error: kycAuditError } = await admin.from("kyc_audit_events").insert({
      user_id: verification.user_id,
      verification_id: verification.id,
      event_type: "provider_webhook",
      status: overallStatus,
      detail_code: overallStatus === "approved" ? "IDENTITY_AND_LIVENESS_CONFIRMED" : "PROVIDER_STATUS_CONFIRMED",
    });
    if (kycAuditError) throw new Error("Could not record verification audit event.");

    if (overallStatus === "approved" && currentProfile.kyc_status !== "approved") {
      const { error: adminAuditError } = await admin.from("admin_audit_logs").insert({
        admin_user_id: null,
        actor_type: "system",
        action: "kyc_approved",
        target_type: "profile",
        target_id: verification.user_id,
        metadata: { verification_id: verification.id, provider: "dojah", reference_id: referenceId },
      });
      if (adminAuditError) throw new Error("Could not record approval audit event.");
    }

    const { error: profileError } = await admin.from("profiles")
      .update({ kyc_status: overallStatus, updated_at: now })
      .eq("id", verification.user_id);
    if (profileError) throw new Error("Could not update account verification status.");
    if (overallStatus === "approved") await provisionSalaryAccount(admin, verification.user_id);
    if (overallStatus === "approved" || overallStatus === "rejected") {
      const approved = overallStatus === "approved";
      await publishUserNotification({
        userId: verification.user_id,
        eventKey: `kyc:${verification.id}:${overallStatus}`,
        title: approved ? "Identity verification approved" : "Identity verification rejected",
        body: approved
          ? "Your identity and liveness checks are approved. Your PaySplit account is ready for eligible financial actions."
          : "Your identity verification was not approved. Review the onboarding guidance and safely retry if the option is available.",
        subject: approved ? "Your PaySplit verification is approved" : "PaySplit verification update",
        metadata: { verification_id: verification.id, status: overallStatus, provider: "dojah" },
      });
    }

    const { error: processedError } = await admin.from("provider_events")
      .update({ processing_status: "processed", processing_started_at: null, processed_at: now })
      .eq("id", providerEventRowId);
    if (processedError) throw new Error("Could not mark webhook event as processed.");
    return Response.json({ received: true, status: overallStatus });
  } catch {
    await admin.from("provider_events")
      .update({ processing_status: "failed", processing_started_at: null })
      .eq("id", providerEventRowId);
    return Response.json({ error: "Webhook verification could not be completed. The provider may retry this event." }, { status: 500 });
  }
}

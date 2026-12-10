import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/app/api/_utils";
import { AdminForbiddenError, requireApiAdmin } from "@/lib/auth";
import { provisionSalaryAccount } from "@/lib/domain/salary-account";
import { publishUserNotification } from "@/lib/notifications/service";

const reviewSchema = z.object({
  verificationId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;

  let context: Awaited<ReturnType<typeof requireApiAdmin>>;
  try {
    context = await requireApiAdmin(auth);
  } catch (error) {
    if (error instanceof AdminForbiddenError) {
      return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
    }
    return NextResponse.json({ error: "Could not verify administrator access." }, { status: 500 });
  }

  const { id: userId } = await params;
  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose an existing verification and an approve or reject decision." }, { status: 400 });
  }

  const { data: verification, error: verificationError } = await context.admin.from("kyc_verifications")
    .select("id,user_id,identity_type,identity_status,face_status,liveness_status,overall_status")
    .eq("id", parsed.data.verificationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (verificationError) return NextResponse.json({ error: "Could not load the user's verification." }, { status: 500 });
  if (!verification) return NextResponse.json({ error: "Verification was not found for this user." }, { status: 404 });

  if (parsed.data.decision === "approved"
    && (verification.identity_status !== "verified"
      || verification.face_status !== "verified"
      || verification.liveness_status !== "verified")) {
    return NextResponse.json({
      error: "Approval requires verified identity and verified face/liveness checks. Sync the Dojah result before approving.",
    }, { status: 409 });
  }

  const { data: profile, error: profileError } = await context.admin.from("profiles")
    .select("kyc_status")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) return NextResponse.json({ error: "Could not load the user's account status." }, { status: 500 });
  if (!profile) return NextResponse.json({ error: "User profile was not found." }, { status: 404 });

  const decision = parsed.data.decision;
  const now = new Date().toISOString();
  const auditReference = `admin-kyc-review:${verification.id}:${decision}:${auth.user.id}:${randomUUID()}`;
  const { error: auditError } = await context.admin.from("admin_audit_logs").insert({
    admin_user_id: auth.user.id,
    actor_type: "admin",
    action: `kyc_sandbox_${decision}`,
    target_type: "profile",
    target_id: userId,
    metadata: {
      verification_id: verification.id,
      previous_status: profile.kyc_status,
      decision,
      provider: "dojah",
    },
    event_reference: auditReference,
  });
  if (auditError && auditError.code !== "23505") {
    return NextResponse.json({ error: "Could not record the admin review audit event." }, { status: 500 });
  }

  const { error: verificationUpdateError } = await context.admin.from("kyc_verifications")
    .update({ overall_status: decision, updated_at: now })
    .eq("id", verification.id)
    .eq("user_id", userId);
  if (verificationUpdateError) {
    return NextResponse.json({ error: "Could not save the verification review decision." }, { status: 500 });
  }

  const { error: profileUpdateError } = await context.admin.from("profiles")
    .update({ kyc_status: decision, updated_at: now })
    .eq("id", userId);
  if (profileUpdateError) {
    return NextResponse.json({ error: "Review decision was saved, but the account status could not be updated." }, { status: 500 });
  }

  const { error: kycAuditError } = await context.admin.from("kyc_audit_events").insert({
    user_id: userId,
    verification_id: verification.id,
    event_type: "admin_sandbox_review",
    status: decision,
    detail_code: decision === "approved" ? "ADMIN_APPROVED_VERIFIED_CHECKS" : "ADMIN_REJECTED_VERIFICATION",
  });
  if (kycAuditError) return NextResponse.json({ error: "Review was saved, but the KYC audit event could not be recorded." }, { status: 500 });

  if (decision === "approved") {
    try {
      await provisionSalaryAccount(userId, context.admin);
    } catch {
      return NextResponse.json({
        status: decision,
        error: "KYC was approved, but salary account provisioning could not be completed. Retry the approval action.",
      }, { status: 503 });
    }
  }

  try {
    const approved = decision === "approved";
    await publishUserNotification({
      userId,
      eventKey: `kyc:${verification.id}:${decision}`,
      title: approved ? "Identity verification approved" : "Identity verification rejected",
      body: approved
        ? "An administrator approved your verified identity and liveness checks. Your PaySplit account is ready for eligible financial actions."
        : "An administrator reviewed your identity verification and did not approve it. Contact support if you need help.",
      subject: approved ? "Your PaySplit verification is approved" : "PaySplit verification update",
      metadata: { verification_id: verification.id, status: decision, provider: "dojah", source: "sandbox_review" },
    });
  } catch {
    return NextResponse.json({
      status: decision,
      error: "The review was saved, but the user notification could not be delivered.",
    }, { status: 503 });
  }

  const { data: salaryAccount, error: salaryError } = decision === "approved"
    ? await context.admin.from("salary_accounts").select("status").eq("user_id", userId).maybeSingle()
    : { data: null, error: null };
  if (salaryError) return NextResponse.json({ error: "Review was saved, but salary account status could not be loaded." }, { status: 500 });

  return NextResponse.json({
    status: decision,
    salaryAccountStatus: salaryAccount?.status || null,
  });
}

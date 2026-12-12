import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export interface NotificationPreferences {
  salaryPayins: boolean;
  kycUpdates: boolean;
  splitExecutions: boolean;
  outboundTransfers: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  salaryPayins: true,
  kycUpdates: true,
  splitExecutions: true,
  outboundTransfers: true,
};

export function resolveNotificationPreferences(raw: unknown): NotificationPreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  const prefs = raw as Record<string, unknown>;
  return {
    salaryPayins: prefs.salaryPayins !== false,
    kycUpdates: prefs.kycUpdates !== false,
    splitExecutions: prefs.splitExecutions !== false,
    outboundTransfers: prefs.outboundTransfers !== false,
  };
}

function isEmailEnabledForEvent(eventKey: string, prefs: NotificationPreferences): boolean {
  const key = eventKey.toLowerCase();
  if (key.startsWith("split-execution:")) return prefs.splitExecutions;
  if (key.startsWith("beneficiary-transfer:") || key.startsWith("outbound-transfer:")) {
    return prefs.outboundTransfers;
  }
  if (key.startsWith("kyc:") || key.startsWith("verification:")) return prefs.kycUpdates;
  if (key.startsWith("salary") || key.startsWith("payin:")) return prefs.salaryPayins;
  return true;
}

export interface UserNotificationInput {
  userId: string;
  eventKey: string;
  title: string;
  body: string;
  subject: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationResult {
  notificationId: string;
  emailStatus: "sent" | "pending" | "sending" | "failed" | "skipped";
}

type EmailDelivery = {
  event_key: string;
  user_id: string;
  recipient_email: string;
  subject: string;
  html_body: string;
  text_body: string;
  status: NotificationResult["emailStatus"];
  lease_expires_at: string | null;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] || character);
}

function emailBodies(title: string, body: string): { html: string; text: string } {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body).replace(/\r?\n/g, "<br>");
  return {
    html: `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#142033"><h1>${safeTitle}</h1><p>${safeBody}</p><p style="color:#64748b">PaySplit account notification</p></body></html>`,
    text: `${title}\n\n${body}\n\nPaySplit account notification`,
  };
}

async function setDeliveryFailure(admin: ReturnType<typeof createAdminClient>, eventKey: string, message: string) {
  const { error } = await admin.from("notification_email_deliveries").update({
    status: "failed",
    lease_expires_at: null,
    last_error: message.slice(0, 500),
    updated_at: new Date().toISOString(),
  }).eq("event_key", eventKey);
  if (error) throw new Error("Could not save transactional email delivery status.");
}

export async function sendNotificationEmail(eventKey: string): Promise<NotificationResult["emailStatus"]> {
  const admin = createAdminClient();
  const { data: delivery, error: deliveryError } = await admin.from("notification_email_deliveries")
    .select("event_key,user_id,recipient_email,subject,html_body,text_body,status,lease_expires_at")
    .eq("event_key", eventKey)
    .maybeSingle();
  if (deliveryError || !delivery) throw new Error("Could not load transactional email delivery.");
  const emailDelivery = delivery as EmailDelivery;
  if (emailDelivery.status === "sent") return "sent";

  const { data: claimed, error: claimError } = await admin.rpc("claim_notification_email", { p_event_key: eventKey });
  if (claimError) throw new Error("Could not claim transactional email delivery.");
  if (claimed !== true) return emailDelivery.status === "sending" ? "sending" : emailDelivery.status;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    await setDeliveryFailure(admin, eventKey, "RESEND_API_KEY and RESEND_FROM_EMAIL must be configured.");
    return "failed";
  }

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": createHash("sha256").update(eventKey).digest("hex"),
      },
      body: JSON.stringify({
        from,
        to: [emailDelivery.recipient_email],
        subject: emailDelivery.subject,
        html: emailDelivery.html_body,
        text: emailDelivery.text_body,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    await setDeliveryFailure(
      admin,
      eventKey,
      error instanceof Error ? `Resend request failed: ${error.message}` : "Resend request failed.",
    );
    return "failed";
  }

  const responseBody = await response.json().catch(() => null) as { id?: unknown; message?: unknown } | null;
  if (!response.ok) {
    const message = typeof responseBody?.message === "string" ? responseBody.message : `Resend returned HTTP ${response.status}.`;
    await setDeliveryFailure(admin, eventKey, message);
    return "failed";
  }

  const { error: updateError } = await admin.from("notification_email_deliveries").update({
    status: "sent",
    resend_id: typeof responseBody?.id === "string" ? responseBody.id : null,
    lease_expires_at: null,
    last_error: null,
    sent_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("event_key", eventKey);
  if (updateError) throw new Error("Email was accepted, but its delivery state could not be saved.");
  return "sent";
}

export async function publishUserNotification(input: UserNotificationInput): Promise<NotificationResult> {
  if (!input.eventKey.trim() || input.eventKey.length > 200) throw new Error("A stable notification event key is required.");
  const admin = createAdminClient();
  const { data: inserted, error: insertError } = await admin.from("notifications").insert({
    user_id: input.userId,
    event_key: input.eventKey,
    title: input.title,
    body: input.body,
    metadata: input.metadata || {},
  }).select("id").maybeSingle();

  let notificationId = inserted?.id as string | undefined;
  if (insertError?.code === "23505") {
    const { data: existing, error: existingError } = await admin.from("notifications")
      .select("id")
      .eq("user_id", input.userId)
      .eq("event_key", input.eventKey)
      .maybeSingle();
    if (existingError || !existing) throw new Error("Could not load the existing in-app notification.");
    notificationId = existing.id;
  } else if (insertError || !notificationId) {
    throw new Error("Could not save the in-app notification.");
  }
  if (!notificationId) throw new Error("Could not resolve the in-app notification identifier.");

  const { data: authUser, error: authError } = await admin.auth.admin.getUserById(input.userId);
  if (authError) throw new Error("Could not load the notification recipient.");
  const email = authUser.user?.email;
  if (!email) return { notificationId, emailStatus: "skipped" };

  const preferences = resolveNotificationPreferences(authUser.user?.user_metadata?.notification_preferences);
  if (!isEmailEnabledForEvent(input.eventKey, preferences)) {
    return { notificationId, emailStatus: "skipped" };
  }

  const bodies = emailBodies(input.title, input.body);
  const { error: emailInsertError } = await admin.from("notification_email_deliveries").insert({
    event_key: input.eventKey,
    user_id: input.userId,
    recipient_email: email,
    subject: input.subject,
    html_body: bodies.html,
    text_body: bodies.text,
  });
  if (emailInsertError && emailInsertError.code !== "23505") {
    throw new Error("Could not queue the transactional email.");
  }
  const emailStatus = await sendNotificationEmail(input.eventKey);
  if (emailStatus === "failed") {
    console.error("Transactional email delivery failed and was queued for retry.");
  }
  return { notificationId, emailStatus };
}

export async function retryNotificationEmails(limit = 25): Promise<{ attempted: number; sent: number; failed: number }> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Email retry limit is invalid.");
  const admin = createAdminClient();
  const { data: retryable, error: retryableError } = await admin.from("notification_email_deliveries")
    .select("event_key")
    .in("status", ["pending", "failed"])
    .order("created_at", { ascending: true })
    .limit(limit);
  if (retryableError) throw new Error("Could not load pending transactional email deliveries.");
  const rows = [...(retryable || [])];
  const remaining = limit - rows.length;
  if (remaining > 0) {
    const { data: expired, error: expiredError } = await admin.from("notification_email_deliveries")
      .select("event_key")
      .eq("status", "sending")
      .lt("lease_expires_at", new Date().toISOString())
      .order("created_at", { ascending: true })
      .limit(remaining);
    if (expiredError) throw new Error("Could not load expired transactional email claims.");
    rows.push(...(expired || []));
  }

  let sent = 0;
  let failed = 0;
  for (const delivery of rows) {
    const status = await sendNotificationEmail(delivery.event_key);
    if (status === "sent") sent += 1;
    if (status === "failed") failed += 1;
  }
  return { attempted: rows.length, sent, failed };
}
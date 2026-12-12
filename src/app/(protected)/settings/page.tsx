import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";
import { resolveNotificationPreferences } from "@/lib/notifications/service";

async function saveNotificationPreferences(formData: FormData) {
  "use server";
  const { supabase, user } = await requireUser();
  const nextPreferences = {
    salaryPayins: formData.get("salaryPayins") === "on",
    kycUpdates: formData.get("kycUpdates") === "on",
    splitExecutions: formData.get("splitExecutions") === "on",
    outboundTransfers: formData.get("outboundTransfers") === "on",
  };

  const { error } = await supabase.auth.updateUser({
    data: {
      ...user.user_metadata,
      notification_preferences: nextPreferences,
    },
  });
  if (error) {
    throw new Error("Could not save notification preferences.");
  }

  revalidatePath("/settings");
  redirect("/settings?saved=1");
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ supabase, user }, params] = await Promise.all([requireUser(), searchParams]);
  const { data } = await supabase
    .from("profiles")
    .select("first_name,last_name,phone,country,kyc_status")
    .eq("id", user.id)
    .maybeSingle();

  const prefs = resolveNotificationPreferences(user.user_metadata?.notification_preferences);

  const items = [
    {
      name: "salaryPayins",
      label: "Salary pay-in confirmations",
      description: "Receive an email when a salary deposit is confirmed into your collection account.",
      checked: prefs.salaryPayins,
    },
    {
      name: "kycUpdates",
      label: "Identity & KYC verification updates",
      description: "Receive updates when your verification status changes or requires action.",
      checked: prefs.kycUpdates,
    },
    {
      name: "splitExecutions",
      label: "Split rule executions",
      description: "Receive a summary when automatic or manual salary split rules run, partially complete, or fail.",
      checked: prefs.splitExecutions,
    },
    {
      name: "outboundTransfers",
      label: "Outbound beneficiary transfers",
      description: "Receive alerts when transfers to external bank beneficiaries settle or fail.",
      checked: prefs.outboundTransfers,
    },
  ] as const;

  return (
    <>
      <PageHeading
        title="Settings"
        description="Your profile, security and notification preferences."
      />

      <div className="space-y-6">
        <div className="surface max-w-2xl divide-y divide-line">
          <div className="p-5">
            <div className="text-sm text-muted">Name</div>
            <div className="mt-1 font-medium">
              {[data?.first_name, data?.last_name].filter(Boolean).join(" ") || "Not set"}
            </div>
          </div>
          <div className="p-5">
            <div className="text-sm text-muted">Email</div>
            <div className="mt-1 font-medium">{user.email}</div>
          </div>
          <div className="p-5">
            <div className="text-sm text-muted">Phone</div>
            <div className="mt-1 font-medium">{data?.phone || "Not set"}</div>
          </div>
          <div className="p-5">
            <div className="text-sm text-muted">Country</div>
            <div className="mt-1 font-medium">{data?.country || "Not set"}</div>
          </div>
          <div className="p-5">
            <div className="text-sm text-muted">KYC status</div>
            <div className="mt-1 font-medium capitalize">{data?.kyc_status || "Not started"}</div>
          </div>
          <div className="p-5">
            <a href="/onboarding" className="text-sm text-sky-700">
              Update profile and onboarding →
            </a>
          </div>
        </div>

        <form action={saveNotificationPreferences} className="surface max-w-2xl divide-y divide-line">
          <div className="p-5">
            <h2 className="font-semibold text-slate-900">Transactional email notifications</h2>
            <p className="mt-1 text-sm text-muted">
              Choose which account events send an email to {user.email}. In-app notifications remain active for all events.
            </p>
            {params.saved === "1" && (
              <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                Notification preferences updated.
              </p>
            )}
          </div>

          {items.map((item) => (
            <label
              key={item.name}
              className="flex cursor-pointer items-start justify-between gap-4 p-5 hover:bg-slate-50/70"
            >
              <div>
                <div className="font-medium text-slate-900">{item.label}</div>
                <p className="mt-1 text-xs text-muted">{item.description}</p>
              </div>
              <input
                type="checkbox"
                name={item.name}
                defaultChecked={item.checked}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
              />
            </label>
          ))}

          <div className="flex justify-end p-5">
            <button type="submit" className="btn-primary">
              Save notification preferences
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
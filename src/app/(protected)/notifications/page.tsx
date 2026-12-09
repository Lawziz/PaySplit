import { NotificationCard } from "@/components/notification-card";
import { PageHeading } from "@/components/page-heading";
import { requireUser } from "@/lib/auth";

export default async function NotificationsPage() {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase.from("notifications")
    .select("id,title,body,event_key,metadata,created_at,read_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error("Could not load your notifications.");
  return <>
    <PageHeading title="Notifications" description="Important updates about your account and transactions." />
    <div className="surface divide-y divide-line">
      {data?.map((notification) => <NotificationCard key={notification.id} notification={notification} />)}
      {!data?.length && <div className="p-12 text-center text-sm text-muted">You are all caught up. No notifications yet.</div>}
    </div>
  </>;
}

import { apiUser, badRequest } from "@/app/api/_utils";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!/^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return badRequest("Invalid notification.");
  const { data, error } = await auth.supabase.from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id,read_at")
    .maybeSingle();
  if (error) return badRequest("Could not mark notification as read.", 500);
  if (!data) return badRequest("Notification not found.", 404);
  return Response.json({ notification: data });
}

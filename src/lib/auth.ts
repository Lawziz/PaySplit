import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function requireUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  return { supabase, user };
}

export class AdminForbiddenError extends Error {
  readonly status = 403;

  constructor() {
    super("Administrator access is required.");
    this.name = "AdminForbiddenError";
  }
}

export async function requireAdmin(userId: string) {
  const { supabase, user } = await requireUser();
  if (!userId || user.id !== userId) throw new AdminForbiddenError();

  const admin = createAdminClient();
  const { data: profile, error } = await admin
    .from("profiles").select("role").eq("id", user.id).single();
  if (error) throw new Error("Could not verify administrator role.");
  if (profile?.role !== "admin") throw new AdminForbiddenError();
  return { supabase, user, admin };
}
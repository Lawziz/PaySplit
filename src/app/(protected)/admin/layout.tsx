import { forbidden } from "next/navigation";
import { AdminForbiddenError, requireAdmin, requireUser } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireUser();
  try {
    await requireAdmin(user.id);
  } catch (error) {
    if (error instanceof AdminForbiddenError) forbidden();
    throw error;
  }
  return children;
}

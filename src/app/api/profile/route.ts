import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { normalizeCountryCode, normalizeProfilePhone } from "@/lib/phone";

const schema = z.object({
  country: z.string().trim().min(2).max(16),
  phone: z.string().trim().min(1).max(32),
  expectedSalaryDay: z.union([z.coerce.number().int().min(1).max(31), z.null()]),
});

export async function PATCH(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid profile.");

  let country: string;
  let phone: string;
  try {
    country = normalizeCountryCode(parsed.data.country);
    phone = normalizeProfilePhone(country, parsed.data.phone);
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Invalid country or phone number.");
  }

  const { error } = await auth.supabase.from("profiles").update({
    country,
    phone,
    expected_salary_day: parsed.data.expectedSalaryDay,
    updated_at: new Date().toISOString(),
  }).eq("id", auth.user.id);
  if (error) return badRequest("We could not save your profile details.", 500);
  return Response.json({ ok: true, country, phone });
}
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";

const schema = z.object({ expectedSalaryDay: z.coerce.number().int().min(1).max(31) });

function nextExpectedDate(day: number, now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const thisMonthDay = Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  let date = new Date(Date.UTC(year, month, thisMonthDay));
  if (date < new Date(Date.UTC(year, month, now.getUTCDate()))) {
    const nextMonth = month + 1;
    date = new Date(Date.UTC(year, nextMonth, Math.min(day, new Date(Date.UTC(year, nextMonth + 1, 0)).getUTCDate())));
  }
  return date.toISOString().slice(0, 10);
}

async function saveExpectedSalaryDay(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Expected salary day must be between 1 and 31.");

  const { data: profile, error } = await auth.supabase.from("profiles")
    .update({ expected_salary_day: parsed.data.expectedSalaryDay, updated_at: new Date().toISOString() })
    .eq("id", auth.user.id)
    .select("expected_salary_day")
    .single();
  if (error || !profile) return badRequest("We could not save your expected salary day.", 500);
  return Response.json({
    expected_salary_day: profile.expected_salary_day,
    next_expected_date: nextExpectedDate(profile.expected_salary_day),
  });
}

export async function POST(request: Request) {
  return saveExpectedSalaryDay(request);
}

export async function PATCH(request: Request) {
  return saveExpectedSalaryDay(request);
}

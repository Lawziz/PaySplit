import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { EligibilityError } from "@/lib/guards/eligibility";
import { previewUserSplit, runSplitExecution } from "@/lib/domain/split-executor";

const requestSchema = z.object({
  dryRun: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid split request.");

  if (parsed.data.dryRun) {
    try {
      const result = await previewUserSplit(auth.user.id);
      return NextResponse.json({
        dryRun: true,
        availableKobo: result.availableKobo,
        preview: result.preview,
      });
    } catch {
      return badRequest("Could not preview split execution.", 500);
    }
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (!idempotencyKey || idempotencyKey.length > 100) {
    return badRequest("Provide a valid Idempotency-Key header.");
  }

  try {
    const result = await runSplitExecution({
      userId: auth.user.id,
      executionType: "manual",
      idempotencyKey,
    });
    return NextResponse.json(result, { status: result.status === "pending" ? 202 : 200 });
  } catch (error) {
    if (error instanceof EligibilityError) return badRequest(error.message, 403);
    if (error instanceof Error && error.message.includes("already in progress")) {
      return badRequest(error.message, 409);
    }
    if (error instanceof Error && error.message.includes("available to split")) {
      return badRequest(error.message, 409);
    }
    return badRequest("Split execution could not be completed.", 500);
  }
}

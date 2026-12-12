import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser, badRequest } from "@/app/api/_utils";
import { postWalletToSalary } from "@/lib/domain/ledger";
import { EligibilityError, requireApprovedKyc } from "@/lib/guards/eligibility";
import { formatNaira } from "@/lib/money";
import { publishUserNotification } from "@/lib/notifications/service";

const transferSchema = z.object({
  amountKobo: z.number().int().positive().safe(),
  idempotencyKey: z.string().trim().min(16).max(100),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const { id: walletId } = await context.params;
  if (!z.string().uuid().safeParse(walletId).success) return badRequest("Invalid wallet ID.", 400);
  const parsed = transferSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message || "Invalid wallet transfer.");

  try {
    await requireApprovedKyc(auth.user.id);
  } catch (error) {
    if (error instanceof EligibilityError) return badRequest(error.message, 403);
    return badRequest("Could not verify account eligibility.", 500);
  }

  const reference = `wallet-to-salary:${auth.user.id}:${walletId}:${parsed.data.idempotencyKey}`;
  try {
    const data = await postWalletToSalary(auth.user.id, walletId, reference, parsed.data.amountKobo);
    const formattedAmount = formatNaira(parsed.data.amountKobo);

    try {
      await publishUserNotification({
        userId: auth.user.id,
        eventKey: `wallet-to-salary:${parsed.data.idempotencyKey}`,
        title: "Wallet funds moved to salary account",
        body: `${formattedAmount} was moved from your wallet to your salary account.`,
        subject: `Wallet transfer to salary account — ${formattedAmount}`,
        metadata: {
          walletId,
          reference,
          amountKobo: String(parsed.data.amountKobo),
          transfer: data,
        },
      });
    } catch (notificationError) {
      console.error("Failed to publish wallet-to-salary notification:", notificationError);
    }

    return NextResponse.json({ data, reference });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("INSUFFICIENT_FUNDS")) return badRequest("Wallet has insufficient available funds.", 409);
    if (message.includes("WALLET_NOT_FOUND")) return badRequest("Wallet not found.", 404);
    if (message.includes("WALLET_NOT_ACTIVE")) return badRequest("Reactivate this wallet before moving funds.", 409);
    if (message.includes("SALARY_ACCOUNT_NOT_ACTIVE")) return badRequest("Your salary account is not ready yet.", 409);
    if (message.includes("WALLET_TRANSFER_REFERENCE_REUSED")) return badRequest("This transfer key was already used for a different request.", 409);
    return badRequest("Could not move wallet funds. Retry using the same request.", 500);
  }
}
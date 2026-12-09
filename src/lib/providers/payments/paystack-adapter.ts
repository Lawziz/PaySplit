import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { requireApprovedKyc } from "@/lib/guards/eligibility";
import type {
  Bank,
  PaymentProvider,
  PayInInput,
  PayInResult,
  PayInVerification,
  ProviderHeaders,
  ProviderUser,
  ResolvedAccount,
  TransferInput,
  TransferRecipientInput,
  TransferRecipient,
  TransferResult,
  TransferStatus,
  VirtualAccount,
} from "@/lib/providers/types";

type PaystackResponse<T> = { status?: boolean; message?: string; data?: T };

class PaystackError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PaystackError";
  }
}

function secretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured.");
  return key;
}

async function paystackRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...Object.fromEntries(new Headers(init?.headers).entries()),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.json().catch(() => ({})) as PaystackResponse<T>;
  if (!response.ok || body.status === false || body.data === undefined) {
    throw new PaystackError(body.message || "Paystack request failed.", response.status);
  }
  return body.data;
}

function transferStatus(value: unknown): TransferStatus {
  switch (String(value || "").toLowerCase()) {
    case "success":
    case "successful":
      return "success";
    case "failed":
    case "reversed":
      return "failed";
    case "queued":
    case "processing":
    case "retrying":
      return "retrying";
    default:
      return "pending";
  }
}

function deterministicSandboxAccount(userId: string, user: ProviderUser, customerReference?: string): VirtualAccount {
  const digits = createHash("sha256").update(`paysplit-sandbox:${userId}`).digest("hex").replace(/[a-f]/g, (c) =>
    String(parseInt(c, 16) % 10),
  );
  const accountNumber = digits.slice(0, 10);
  return {
    accountNumber,
    accountName: [user.firstName, user.lastName].filter(Boolean).join(" ") || "PaySplit Sandbox User",
    bankName: "PaySplit Sandbox Bank",
    providerReference: `sandbox_${userId}`,
    customerReference: customerReference || null,
    status: "active",
  };
}

function isSandboxDvaRestriction(error: unknown): boolean {
  if (!(error instanceof PaystackError) || !process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_")) return false;
  return error.status === 400 || error.status === 403;
}

function getHeader(headers: ProviderHeaders, name: string): string | null {
  return headers instanceof Headers
    ? headers.get(name)
    : headers[name] ?? headers[name.toLowerCase()] ?? null;
}

function validatePositiveKobo(amountKobo: number) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new Error("Payment amounts must be positive safe integer kobo.");
  }
}

async function initiatePaystackTransfer(input: TransferInput): Promise<TransferResult> {
  validatePositiveKobo(input.amountKobo);
  await requireApprovedKyc(input.userId);
  const data = await paystackRequest<{ reference: string; transfer_code: string; status: string }>("/transfer", {
    method: "POST",
    body: JSON.stringify({
      source: "balance",
      amount: input.amountKobo,
      recipient: input.recipientCode,
      reference: input.reference,
      reason: input.reason,
      currency: input.currency || "NGN",
    }),
  });
  return { reference: input.reference, providerReference: data.transfer_code, status: transferStatus(data.status) };
}

export const paystackAdapter: PaymentProvider = {
  async resolveAccount(accountNumber: string, bankCode: string): Promise<ResolvedAccount> {
    if (!/^\d{10}$/.test(accountNumber) || !bankCode.trim()) {
      throw new Error("Enter a valid Nigerian account number and bank code.");
    }
    const params = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
    let data: { account_name: string; account_number: string; bank_id?: number };
    try {
      data = await paystackRequest<{ account_name: string; account_number: string; bank_id?: number }>(`/bank/resolve?${params}`);
    } catch (error) {
      if (process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_") && error instanceof PaystackError
        && (error.status === 400 || error.status === 404)) {
        throw new Error("Paystack test mode cannot resolve this account. Use a supported test account and bank code.");
      }
      throw error;
    }
    if (!data.account_name?.trim() || data.account_number !== accountNumber) {
      throw new Error("Paystack returned incomplete or mismatched account details.");
    }
    return { accountName: data.account_name.trim(), accountNumber: data.account_number, ...(data.bank_id ? { bankId: data.bank_id } : {}) };
  },

  async listBanks(): Promise<Bank[]> {
    const data = await paystackRequest<Array<{ name: string; code: string; id: number }>>("/bank?country=nigeria&perPage=100");
    return data.map(({ name, code, id }) => ({ name, code, id }));
  },

  async provisionVirtualAccount(user: ProviderUser): Promise<VirtualAccount> {
    if (!user.email) throw new Error("A verified email address is required to provision a salary account.");
    let customer: { customer_code: string };
    try {
      customer = await paystackRequest<{ customer_code: string }>("/customer", {
        method: "POST",
        body: JSON.stringify({
          email: user.email,
          first_name: user.firstName || undefined,
          last_name: user.lastName || undefined,
          phone: user.phone || undefined,
        }),
      });
    } catch (error) {
      if (!(error instanceof PaystackError) || error.status !== 400) throw error;
      customer = await paystackRequest<{ customer_code: string }>(`/customer/${encodeURIComponent(user.email)}`);
    }
    try {
      const account = await paystackRequest<{
        id: string | number;
        account_number: string;
        account_name: string;
        bank: { name: string };
        dedicated_account?: { id: string };
      }>("/dedicated_account", {
        method: "POST",
        body: JSON.stringify({ customer: customer.customer_code, preferred_bank: "wema-bank" }),
      });
      const providerReference = account.dedicated_account?.id ?? account.id;
      if (!/^\d{10}$/.test(account.account_number) || !account.account_name || !account.bank?.name || providerReference === undefined) {
        throw new Error("Paystack returned incomplete dedicated account details.");
      }
      return {
        accountNumber: account.account_number,
        accountName: account.account_name,
        bankName: account.bank.name,
        providerReference: String(providerReference),
        customerReference: customer.customer_code,
        status: "active",
      };
    } catch (error) {
      if (isSandboxDvaRestriction(error)) return deterministicSandboxAccount(user.id, user, customer.customer_code);
      throw error;
    }
  },

  async initializePayIn(input: PayInInput): Promise<PayInResult> {
    validatePositiveKobo(input.amountKobo);
    const data = await paystackRequest<{ authorization_url: string; access_code: string; reference: string }>("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        reference: input.reference,
        callback_url: input.callbackUrl,
        metadata: input.metadata,
      }),
    });
    return { authorizationUrl: data.authorization_url, accessCode: data.access_code, reference: data.reference };
  },

  async verifyPayIn(reference: string): Promise<PayInVerification> {
    const data = await paystackRequest<{
      reference: string;
      amount: number;
      currency: string;
      status: string;
      channel?: string;
      receiver_bank_account_number?: string;
      receiver_account_number?: string;
      dedicated_account?: { id?: string | number };
      authorization?: {
        receiver_bank_account_number?: string;
        receiver_account_number?: string;
      };
      metadata?: {
        receiver_bank_account_number?: string;
        receiver_account_number?: string;
        dedicated_account_id?: string | number;
      };
      customer?: { customer_code?: string };
    }>(`/transaction/verify/${encodeURIComponent(reference)}`);
    const accountNumber = [
      data.receiver_bank_account_number,
      data.receiver_account_number,
      data.authorization?.receiver_bank_account_number,
      data.authorization?.receiver_account_number,
      data.metadata?.receiver_bank_account_number,
      data.metadata?.receiver_account_number,
    ].find((candidate) => typeof candidate === "string" && /^\d{10}$/.test(candidate)) || null;
    const status = String(data.status).toLowerCase();
    return {
      reference: data.reference,
      amountKobo: data.amount,
      currency: data.currency,
      status: status === "success" ? "success" : status === "failed" ? "failed" : "pending",
      channel: data.channel || null,
      receiverAccountNumber: accountNumber,
      providerAccountId: String(data.metadata?.dedicated_account_id ?? data.dedicated_account?.id ?? "") || null,
      customerReference: data.customer?.customer_code || null,
    };
  },

  async createTransferRecipient(input: TransferRecipientInput): Promise<TransferRecipient> {
    if (!/^\d{10}$/.test(input.accountNumber) || !input.bankCode.trim() || !input.name.trim()) {
      throw new Error("A valid Nigerian beneficiary account is required.");
    }
    const data = await paystackRequest<{ recipient_code: string }>("/transferrecipient", {
      method: "POST",
      body: JSON.stringify({
        type: "nuban",
        name: input.name,
        account_number: input.accountNumber,
        bank_code: input.bankCode,
        currency: input.currency || "NGN",
      }),
    });
    return { recipientCode: data.recipient_code };
  },

  initiateTransfer: initiatePaystackTransfer,

  async transfer(input: TransferInput): Promise<TransferResult> {
    return initiatePaystackTransfer(input);
  },

  async verifyTransfer(reference: string): Promise<TransferResult> {
    const data = await paystackRequest<{
      reference: string;
      transfer_code: string;
      status: string;
      message?: string | null;
    }>(`/transfer/verify/${encodeURIComponent(reference)}`);
    const status = transferStatus(data.status);
    return {
      reference: data.reference,
      providerReference: data.transfer_code,
      status,
      failureReason: status === "failed" ? data.message || null : null,
    };
  },

  async handleWebhook(rawBody: string, headers: ProviderHeaders): Promise<unknown> {
    const signature = getHeader(headers, "x-paystack-signature");
    if (!signature) throw new Error("Missing Paystack webhook signature.");
    const webhookSecret = process.env.PAYSTACK_SECRET_KEY || process.env.PAYSTACK_WEBHOOK_SECRET;
    if (!webhookSecret) throw new Error("PAYSTACK_SECRET_KEY or PAYSTACK_WEBHOOK_SECRET is not configured.");
    const expected = createHmac("sha512", webhookSecret).update(rawBody).digest("hex");
    const received = Buffer.from(signature);
    const expectedBytes = Buffer.from(expected);
    if (received.length !== expectedBytes.length || !timingSafeEqual(received, expectedBytes)) {
      throw new Error("Invalid Paystack webhook signature.");
    }
    return JSON.parse(rawBody) as unknown;
  },
};

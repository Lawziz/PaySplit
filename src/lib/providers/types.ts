export type VerificationStatus =
  | "not_started"
  | "in_progress"
  | "pending_review"
  | "action_required"
  | "approved"
  | "rejected"
  | "reverification_required";

export type TransferStatus = "pending" | "success" | "failed" | "retrying";

export type ProviderHeaders = Headers | Record<string, string>;

export interface VerificationStartInput {
  referenceId: string;
  country: string;
  user: {
    id: string;
    email?: string;
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
  };
}

export interface VerificationResult {
  referenceId: string;
  status: VerificationStatus;
  identityVerified: boolean;
  livenessVerified: boolean;
  identityType?: "bvn" | "nin";
  identifier?: string;
  failureCode?: string;
}

export interface VerificationProvider {
  startKyc(input: VerificationStartInput): Promise<{ referenceId: string; status: VerificationStatus }>;
  getStatus(referenceId: string): Promise<VerificationResult>;
  handleWebhook(rawBody: string, headers: ProviderHeaders): Promise<unknown>;
}

export interface ProviderUser {
  id: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  country?: string | null;
}

export interface Bank {
  name: string;
  code: string;
  id?: number;
}

export interface ResolvedAccount {
  accountName: string;
  accountNumber: string;
  bankId?: number;
}

export interface VirtualAccount {
  accountNumber: string;
  accountName: string;
  bankName: string;
  providerReference: string;
  customerReference?: string | null;
  status: "active" | "provisioning";
}

export interface PayInInput {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface PayInResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export interface PayInVerification {
  reference: string;
  amountKobo: number;
  currency: string;
  status: "pending" | "success" | "failed";
  channel: string | null;
  receiverAccountNumber: string | null;
  providerAccountId: string | null;
  customerReference: string | null;
}

export interface TransferInput {
  userId: string;
  amountKobo: number;
  recipientCode: string;
  reference: string;
  reason?: string;
  currency?: string;
}

export interface TransferRecipientInput {
  name: string;
  accountNumber: string;
  bankCode: string;
  currency?: string;
}

export interface TransferRecipient {
  recipientCode: string;
}

export interface TransferResult {
  reference: string;
  providerReference: string;
  status: TransferStatus;
  failureReason?: string | null;
}

export interface PaymentProvider {
  resolveAccount(accountNumber: string, bankCode: string): Promise<ResolvedAccount>;
  listBanks(): Promise<Bank[]>;
  provisionVirtualAccount(user: ProviderUser): Promise<VirtualAccount>;
  initializePayIn(input: PayInInput): Promise<PayInResult>;
  verifyPayIn(reference: string): Promise<PayInVerification>;
  createTransferRecipient(input: TransferRecipientInput): Promise<TransferRecipient>;
  initiateTransfer(input: TransferInput): Promise<TransferResult>;
  transfer(input: TransferInput): Promise<TransferResult>;
  verifyTransfer(reference: string): Promise<TransferResult>;
  handleWebhook(rawBody: string, headers: ProviderHeaders): Promise<unknown>;
}

# PaySplit — codebase foundation

This project is the first implementation slice for the PaySplit PRD v1.2, using the supplied Figma export as the UI reference.

## Stack

- Next.js App Router + TypeScript
- Tailwind CSS
- Supabase Auth + PostgreSQL + Row Level Security
- Paystack (server-side adapter/webhook setup pending provider credentials and capability confirmation)
- Dojah (BVN/NIN lookup and selfie face-match adapters; sandbox credentials and liveness-flow configuration required)
- Resend (transactional email integration pending verified sender domain)
- Vitest for domain tests

## Important scope and safety notes

This is an implementation milestone, not a claim that the complete PRD Definition of Done has been met. The PRD requires a provider that can provision a dedicated virtual salary collection account, confirm incoming salary payments, and support beneficiary payouts. Those capabilities must be confirmed for the actual Paystack account/product before enabling money movement.

The UI and database are structured for the PRD. Provider calls that could move money or verify sensitive identity data are deliberately not simulated. BVN/NIN lookup and selfie face-match integration are implemented as a server-side Dojah flow. Active liveness is deliberately not inferred from a selfie match; when `DOJAH_LIVENESS_REQUIRED=true`, the account remains pending review until the configured liveness provider workflow is confirmed. Live financial movement, virtual-account provisioning, salary confirmation, ledger posting and automatic split execution remain disabled until provider capabilities and controls are completed.

Financial amounts are stored in integer kobo. The pure split preview engine is implemented and tested, but it is not a financial execution engine. A production processor must run inside a single database transaction, reserve funds, post balanced double-entry ledger entries, enforce idempotency, and reconcile uncertain provider outcomes before retries.

## Environment variables

Copy `.env.example` to `.env.local` and fill values in your local environment only.

Required public variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Server-only secrets:
- `DOJAH_SECRET_KEY`
- `DOJAH_APP_ID`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; required for protected KYC writes)
- `PII_ENCRYPTION_KEY` (base64-encoded 32-byte AES-256-GCM key; required for BVN/NIN encryption)
- `DOJAH_ENVIRONMENT=sandbox` or `live`
- `DOJAH_BASE_URL=https://sandbox.dojah.io` for sandbox
- `RESEND_API_KEY`
- `PAYSTACK_SECRET_KEY` **additional required variable not in the supplied list**
- `PAYSTACK_WEBHOOK_SECRET` **additional required variable not in the supplied list**

`NEXT_PUBLIC_DOJAH_PUBLIC_KEY` and `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` are only exposed to the browser if the provider's documented integration requires it. Never put a secret key in a `NEXT_PUBLIC_` variable.

## Setup

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and enter the Supabase URL, publishable key, service-role key, Dojah sandbox credentials and generated PII encryption key.
3. In Supabase SQL Editor, run `supabase/migrations/0001_initial_schema.sql` and then `supabase/migrations/0002_kyc_verification.sql`.
4. In Supabase Authentication settings, enable email confirmation and configure the local redirect URL: `http://localhost:3000/auth/callback`.
5. Install dependencies and start the app:

```bash
npm install
npm run dev
```

6. Open `http://localhost:3000/signup`, register, and verify your email.
7. Sign in and continue onboarding.

## Commands

```bash
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```

## Current implementation

- Signup and login through Supabase Auth; email verification callback
- Protected application shell
- Dashboard backed by the user's Supabase records (empty states are real, not sample balances)
- Profile and expected salary day setup
- Nigeria BVN-or-NIN identity lookup through Dojah (sandbox/live base URL configurable)
- Explicit KYC consent, AES-256-GCM encryption of identity numbers, masked display and audit events
- Browser camera capture and Dojah selfie face-match request with actionable permission/capture/provider errors
- Fail-closed KYC status: face match is not treated as liveness; required liveness remains pending review until provider confirmation
- Wallet create/list
- Beneficiary create/list (account name lookup intentionally not enabled)
- Draft split rule create/list with one-rule-per-destination validation
- Transaction list and salary account empty state
- Admin role guard and basic admin overview
- Pure split calculation preview with PRD priority, original-percentage-base, insufficient-funds and remainder rules
- Initial PostgreSQL schema, RLS policies and OpenAPI 3.1 contract
- Paystack webhook signature verification shell; no financial event is processed yet

## Next engineering sequence

1. Confirm the provider's dedicated virtual account and payout products, sandbox access, webhook event types, settlement semantics, fees and limits.
2. Implement provider adapters and contract tests.
3. Add a database-only atomic split processor and double-entry posting RPC; make ledger tables immutable to application users.
4. Add provider-event persistence/idempotency and reconciliation jobs.
5. Complete the Dojah EasyOnboard liveness integration and its authenticated provider result callback. The current selfie endpoint performs face matching; it does not by itself establish active liveness. Keep `DOJAH_LIVENESS_REQUIRED=true` until that workflow is configured and verified.
6. Add Resend verification/transactional templates and notification deduplication.
7. Finish beneficiary lookup, rule edit/pause/resume/delete, wallet detail and movement, split history, statements, receipts, admin user detail and test pay-in flow.
8. Add integration and end-to-end tests against provider sandboxes; complete security review.

## Design reference

The supplied Figma export was reviewed. The KYC onboarding flow follows the Profile Verification reference: three-stage progress, profile basics, Nigerian identity method selection, BVN/NIN entry, camera face capture and provider-backed result feedback. The source reference is `design-reference/Profile KYC.png`; other supplied screen references are also retained in `design-reference/`.
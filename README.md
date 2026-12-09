# PaySplit — codebase foundation

This project implements the PaySplit PRD v1.2 stages using the supplied Figma export as the UI reference.

## Stack

- Next.js App Router + TypeScript
- Tailwind CSS
- Supabase Auth + PostgreSQL + Row Level Security
- Paystack (server-side payment adapter, salary pay-in and transfer webhook reconciliation)
- Dojah (EasyOnboard, BVN/NIN verification, liveness status and signed webhook integration)
- Resend (deduplicated transactional email delivery and retry queue)
- Vitest for domain tests

## Important scope and safety notes

This is an implementation milestone, not a claim that the complete PRD Definition of Done has been met. The PRD requires a provider that can provision a dedicated virtual salary collection account, confirm incoming salary payments, and support beneficiary payouts. Those capabilities must be confirmed for the actual Paystack account/product before enabling money movement.

Provider integrations require valid credentials, registered webhooks, and confirmation that the configured Paystack and Dojah products support the intended production flows. Active liveness is never inferred from face matching alone; when `DOJAH_LIVENESS_REQUIRED=true`, KYC remains pending until Dojah confirms liveness. Configure and test provider capabilities before enabling live financial movement.

Financial amounts are stored in integer kobo. Ledger entries are authoritative for balances, split allocations, and statement opening/closing balances. Apply database migrations before using the corresponding routes.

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
- `RESEND_FROM_EMAIL` (must use a verified sender domain)
- `PAYSTACK_SECRET_KEY`
- `PAYSTACK_WEBHOOK_SECRET` (may fall back to `PAYSTACK_SECRET_KEY`)
- `CRON_SECRET` (protects `/api/cron/tick`)
- GitHub Actions variable `PAYSPLIT_BASE_URL` and secret `CRON_SECRET` for scheduled processing

`NEXT_PUBLIC_DOJAH_PUBLIC_KEY` and `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` are only exposed to the browser if the provider's documented integration requires it. Never put a secret key in a `NEXT_PUBLIC_` variable.

## Setup

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and enter the Supabase URL, publishable key, service-role key, Dojah sandbox credentials and generated PII encryption key.
3. In Supabase SQL Editor, apply `supabase/migrations/0001_initial_schema.sql` through `0007_stage4_notifications_statements_cron.sql` in numeric order.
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
- Ledger-derived salary, wallet, beneficiary-transfer and total-balance dashboard; active rules and recent split/ledger activity
- Profile and expected salary day setup
- Nigeria BVN-or-NIN identity lookup through Dojah (sandbox/live base URL configurable)
- Explicit KYC consent, AES-256-GCM encryption of identity numbers, masked display and audit events
- Browser camera capture and Dojah selfie face-match request with actionable permission/capture/provider errors
- Fail-closed KYC status: face match is not treated as liveness; required liveness remains pending review until provider confirmation
- Wallet create/list
- Beneficiary create/list (account name lookup intentionally not enabled)
- Draft split rule create/list with one-rule-per-destination validation
- Filterable transaction history, detail receipts, CSV/PDF statements and salary account controls
- In-app notifications with read state, Resend email delivery idempotency and cron retries
- Secured scheduled pay-cycle execution and Paystack transfer reconciliation
- Admin role guard and basic admin overview
- Pure split calculation preview with PRD priority, original-percentage-base, insufficient-funds and remainder rules
- Initial PostgreSQL schema, RLS policies and OpenAPI 3.1 contract

## Next engineering sequence

1. Confirm the provider's dedicated virtual account and payout products, sandbox access, webhook event types, settlement semantics, fees and limits.
2. Apply the latest additive migrations and verify Supabase RLS, RPC permissions and backup/recovery procedures.
3. Configure and test Dojah EasyOnboard liveness callbacks and Paystack pay-in/DVA/transfer capabilities in their provider sandboxes.
4. Configure a verified Resend sender and GitHub Actions cron secrets/variables, then verify email retry and scheduled reconciliation behavior.
5. Add integration and end-to-end tests against provider sandboxes; complete security review before live money movement.

## Design reference

The supplied Figma export was reviewed. The KYC onboarding flow follows the Profile Verification reference: three-stage progress, profile basics, Nigerian identity method selection, BVN/NIN entry, camera face capture and provider-backed result feedback. The source reference is `design-reference/Profile KYC.png`; other supplied screen references are also retained in `design-reference/`.
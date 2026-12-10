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

This delivery includes the responsive web application and shared API/backend, not a separate native mobile application. Authenticated API routes accept either the web Supabase session cookie or a Supabase user access token in `Authorization: Bearer <token>`, allowing a future mobile client to use the same backend. The server-side service-role key is never accepted from clients.

## Environment variables

Copy `.env.example` to `.env.local` and fill values in your local environment only.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser/server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser/server | Supabase publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | KYC, ledger, admin and webhook database operations; never expose to a browser |
| `DOJAH_APP_ID` | Server only | Dojah application ID returned to the authenticated widget bootstrap |
| `NEXT_PUBLIC_DOJAH_PUBLIC_KEY` | Browser | Dojah public key used by EasyOnboard |
| `NEXT_PUBLIC_DOJAH_WIDGET_ID` | Browser/server | EasyOnboard widget ID or full widget URL |
| `DOJAH_SECRET_KEY` | Server only | Dojah API and webhook verification |
| `DOJAH_ENVIRONMENT` | Server only | `sandbox` or `live` |
| `DOJAH_BASE_URL` | Server only | Provider API base URL; sandbox default is `https://sandbox.dojah.io` |
| `DOJAH_STATUS_PATH` | Server only | Dojah authoritative status endpoint path |
| `DOJAH_EASYONBOARD_TEST_MODE` | Server only | Enables the BVN/NIN fallback flow for widget sandbox testing |
| `DOJAH_LIVENESS_REQUIRED` | Server only | Requires provider-confirmed active liveness before approval |
| `DOJAH_FACE_MATCH_MIN_SCORE` | Server only | Minimum configured face-match score |
| `PII_ENCRYPTION_KEY` | Server only | Base64-encoded 32-byte AES-256-GCM key for encrypted BVN/NIN and bank-account data |
| `PAYSTACK_SECRET_KEY` | Server only | Paystack server API; use a test key for sandbox |
| `PAYSTACK_WEBHOOK_SECRET` | Server only | Paystack webhook HMAC secret; may fall back to the secret API key |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Browser | Optional Paystack public key for provider UI integrations |
| `RESEND_API_KEY` | Server only | Transactional email delivery |
| `RESEND_FROM_EMAIL` | Server only | Sender using a verified Resend domain |
| `CRON_SECRET` | Server only/GitHub secret | Bearer token protecting `/api/cron/tick` |
| `ADMIN_PAYIN_SIMULATOR_ENABLED` | Server only | Set `true` only for sandbox/demo admin salary pay-ins; simulator refuses a `sk_live_` Paystack key |
| `NEXT_PUBLIC_APP_URL` | Browser/server | Public app origin |
| `PAYSPLIT_BASE_URL` | GitHub Actions variable | Application URL called by the scheduled workflow |

Never put server-only credentials in a `NEXT_PUBLIC_` variable or commit `.env.local`.

## Setup

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and enter the Supabase URL, publishable key, service-role key, Dojah sandbox credentials, Paystack test credentials and generated PII encryption key.
3. In Supabase SQL Editor, apply migrations `0001_initial_schema.sql` through `0008_stage5_admin_tools.sql` in numeric order. Migrations are additive; do not drop existing tables.
4. In Supabase Authentication settings, enable email confirmation and configure the local redirect URL: `http://localhost:3000/auth/callback`.
5. Install dependencies and start the app:

```bash
npm install
npm run dev
```

6. Open `http://localhost:3000/signup`, register, and verify your email.
7. Sign in and continue onboarding.

### Promote a trusted admin user

Only promote a controlled account. The profile table intentionally does not store email; this joins the matching Supabase Auth user:

```sql
UPDATE public.profiles AS p
SET role = 'admin'
FROM auth.users AS u
WHERE u.id = p.id
  AND u.email = 'admin@example.com';
```

The admin portal is at `/admin`. Both admin pages and `/api/admin/*` verify `profiles.role = 'admin'` on the server. Admin user-detail access and test pay-ins are recorded in `admin_audit_logs`.

### End-to-end sandbox demo

1. Use Dojah sandbox credentials, a configured EasyOnboard app/widget, and Paystack `sk_test_` credentials. Set `ADMIN_PAYIN_SIMULATOR_ENABLED=true`; never enable the simulator with live Paystack credentials.
2. Register a customer, finish profile basics, launch EasyOnboard (or use the explicit fallback test mode), and wait for the signed Dojah webhook to confirm identity and liveness. Only provider-confirmed approval provisions an active salary account.
3. Create wallets, resolve and save a test beneficiary, and create split rules. Keep the customer's account KYC-approved to activate rules and execute money-moving actions.
4. Promote a separate trusted account using the SQL above and sign in as that admin. Open `/admin`, choose the approved customer with an active salary account, enter an NGN amount and optional stable reference, and leave “Trigger active split rules immediately” enabled to exercise the sandbox simulator.
5. Review the resulting salary payment, balanced ledger entries, split execution/items, user notification, and admin audit log in the Supabase dashboard and customer transaction history. Re-submit the same reference to verify idempotency; reusing it for different details must return a conflict.
6. Configure provider webhook URLs and GitHub Actions `PAYSPLIT_BASE_URL`/`CRON_SECRET` for webhook and scheduled-job sandbox tests. The admin simulator records an explicitly marked internal test payment; it does not call Paystack or simulate provider settlement.

Admin test pay-ins are not substitutes for Paystack end-to-end pay-in verification. Keep this explicit simulator disabled outside a controlled sandbox/demo environment.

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
- Wallet create/list/detail/edit and ledger-derived wallet-to-salary movement
- Beneficiary account resolution, masked create/list/detail and safe archive
- Draft split rule create/list with one-rule-per-destination validation
- Filterable transaction history, detail receipts, CSV/PDF statements and salary account controls
- In-app notifications with read state, Resend email delivery idempotency and cron retries
- Automatic split execution after confirmed salary pay-ins, plus secured Paystack transfer reconciliation and notification-email retries
- Strict admin role guard, platform metrics, searchable user directory, masked user-detail audit views and sandbox pay-in simulator
- Pure split calculation preview with PRD priority, original-percentage-base, insufficient-funds and remainder rules
- Initial PostgreSQL schema, RLS policies and OpenAPI 3.1 contract with cookie and bearer authentication

## Next engineering sequence

1. Confirm the provider's dedicated virtual account and payout products, sandbox access, webhook event types, settlement semantics, fees and limits.
2. Apply the latest additive migrations and verify Supabase RLS, RPC permissions and backup/recovery procedures.
3. Configure and test Dojah EasyOnboard liveness callbacks and Paystack pay-in/DVA/transfer capabilities in their provider sandboxes. Admin test pay-ins are isolated from real provider payment events.
4. Configure a verified Resend sender and GitHub Actions cron secrets/variables, then verify email retry and transfer reconciliation. Expected salary dates are informational and do not trigger splits.
5. Add integration and end-to-end tests against provider sandboxes; complete security review before live money movement.

## Architecture and tool choices

See [docs/TOOL_CHOICE_WRITEUP.md](./docs/TOOL_CHOICE_WRITEUP.md) for the architecture rationale and provider boundaries.

## Design reference

The supplied Figma exports in [`../PaySplit_figma/`](../PaySplit_figma/) are the visual source of truth for responsive web parity. They include authentication, dashboard, profile/KYC, wallets, salary partition/rules, transaction history and notifications/settings screens. They are references for the web delivery; they do not imply a native mobile application is part of this release.
# PaySplit

**PaySplit is a salary-allocation platform that helps people decide how their salary should be distributed before payday.** Users configure Wallets, Beneficiaries and priority-based split rules; once an eligible salary payment is confirmed, the platform records the receipt and executes the applicable allocations. The product includes customer onboarding, identity-verification workflows, financial activity and statements, notifications, and an administrative workspace.

This repository contains the responsive web application and shared backend/API described by the **PaySplit Product Requirements Document (PRD) v1.2**. The PRD is included at [`docs/PaySplit_PRD_v1.2.docx`](./docs/PaySplit_PRD_v1.2.docx). The supplied Figma exports are included in `design-reference/` as the visual reference for the web experience. This release is a web application; it does not include a separate native iOS or Android app.

## Product scope and delivery status

The implementation covers the principal v1 customer and administrative workflows: account access and onboarding, Nigeria BVN/NIN verification integration, salary-account workflows, Wallets and Beneficiaries, split-rule configuration and execution, transaction history, receipts and statements, notification handling, and administrative oversight.

The codebase also includes the core reliability and security foundations required by the PRD: server-side authorization, role checks, Row Level Security, encrypted sensitive identity data, a double-entry ledger, idempotency controls, signed webhook processing, audit records, and a secured scheduled-job endpoint.

The application implementation is substantially aligned with the PRD's v1 functional scope. **Production readiness remains dependent on environment-specific verification**, including provider account eligibility and product enablement, production credentials, verified email sender domain, webhook and scheduled-job configuration, applied database migrations, end-to-end testing, operational monitoring, and the relevant compliance/security approvals. A code path or sandbox demonstration is not evidence that a live financial provider flow has been approved or successfully settled.

## Technology stack

| Layer | Technology | Role in PaySplit | Why it was selected |
| --- | --- | --- | --- |
| Web application | **Next.js 15 App Router** | Responsive application, server-rendered pages and API route handlers | Provides a unified React application and server boundary for authenticated workflows, webhooks and privileged operations without introducing a separate backend service. |
| Language | **TypeScript** | Application, API and domain logic | Makes data contracts explicit across UI, financial calculations and provider adapters; catches many integration errors during development. |
| UI | **React 19 + Tailwind CSS 3** | Interactive screens and responsive styling | Supports reusable interface components and consistent responsive layouts while keeping styling close to the component implementation. |
| Authentication and database | **Supabase Auth + PostgreSQL** | Registration, sessions, profiles and persistent product/financial data | Combines managed authentication with a relational database suited to transactional records, constraints and auditable financial operations. |
| Data access security | **PostgreSQL Row Level Security (RLS)** | Customer data isolation and database access policies | Enforces ownership rules at the data layer in addition to application-level authorization. |
| Payment integration | **Paystack** | Bank resolution, virtual-account/pay-in and transfer integration, verification and webhook reconciliation | Provides a Nigeria-focused payment integration path for the bank and transfer workflows required by the initial market. Actual product availability depends on Paystack account approval and configuration. |
| Identity verification | **Dojah EasyOnboard** | BVN/NIN onboarding, face matching and provider-confirmed liveness/status | Provides a provider integration for the Nigeria identity-verification journey, with server-side status confirmation rather than trusting browser callbacks. |
| Transactional email | **Resend** | Event-driven transactional email delivery | Offers a dedicated email API and idempotency support suitable for notification delivery and retry handling. Production sending requires a verified sender domain; the Resend test sender is restricted. |
| Domain testing | **Vitest** | Unit tests for financial and domain logic | Keeps core calculations and rules testable independently of external providers and the browser. |
| Deployment and scheduling | **Vercel + GitHub Actions** | Web hosting and scheduled invocation of secured application jobs | Vercel provides a natural deployment target for Next.js; GitHub Actions supplies scheduled execution without relying on a continuously running application process. |
| API contract | **OpenAPI 3.1** | Documents the HTTP API and supported authentication modes | Makes the API easier to inspect, integrate and extend, including for a future mobile client. |

### Architectural decisions

- **The server and database are authoritative.** The browser does not decide whether a user is KYC-approved, whether funds are available, or whether a payment has settled. Sensitive operations are validated server-side and against provider/database state.
- **PostgreSQL is the financial source of truth.** Amounts are stored as integer kobo. Ledger entries, rather than mutable display balances, are authoritative for balances, allocations and statement totals.
- **Financial movements are recorded transactionally.** The ledger uses balanced debit/credit entries and unique references to prevent duplicate posting. Provider events are authenticated, deduplicated and reconciled before they update financial state.
- **Customer data is isolated.** Supabase RLS limits customer access to their own records. Privileged service-role operations remain server-side; the service-role key is never exposed to the browser.
- **KYC fails closed.** Face matching alone is not treated as proof of active liveness. When `DOJAH_LIVENESS_REQUIRED=true`, approval remains pending until the configured provider confirms the required liveness result.
- **Provider integrations are replaceable boundaries.** Payment, identity and email services are called from server-side integration layers, keeping provider-specific details out of core product rules where practical.
- **The API supports future clients.** Authenticated API routes accept the web Supabase session cookie or a Supabase user access token in `Authorization: Bearer <token>`. This supports a future native client without claiming that one is included in this delivery.

More detailed provider boundaries and technology-selection rationale are documented in [`docs/TOOL_CHOICE_WRITEUP.md`](./docs/TOOL_CHOICE_WRITEUP.md).

## Functional capabilities

### Customer experience

- Supabase signup, login, email-verification callback and protected application shell.
- Profile setup, country/phone details, expected salary day and onboarding continuation.
- Nigeria BVN-or-NIN verification workflow through Dojah, including consent, encrypted identity data, masked presentation, face-match request and provider status synchronization.
- Salary-account details and expected salary-date controls.
- Wallet creation and management, optional targets, details and ledger-derived balances.
- Beneficiary account resolution, saved beneficiary management and safe archival.
- Fixed-amount and percentage split rules, priority handling, one rule per destination, editing and execution controls.
- Automatic split processing after a qualifying salary payment is confirmed, plus manual execution where permitted.
- Transaction history, transaction detail views, receipts, CSV/PDF statements and salary activity summaries.
- In-app notifications with read state, plus transactional email delivery with deduplication and retry handling
.
- Settings and notification preferences.

### Administration and operations

- Protected admin area and server-side role enforcement.
- Platform metrics and searchable user directory.
- Masked user-detail views with audit logging.
- Visibility into verification status, salary activity, destinations, split rules and execution outcomes.
- Controlled admin test-pay-in simulator for sandbox/demo use, with explicit safeguards against use with a live Paystack secret.
- Secured scheduled-job endpoint for pay-cycle processing, reconciliation and email retries.

### Financial and security controls

- Integer-kobo money representation and ledger-derived balances.
- Double-entry financial ledger and transaction references.
- Idempotency protections for repeated provider events and financial operations.
- Signed Paystack and Dojah webhook validation and server-side reconciliation.
- AES-256-GCM encryption for stored BVN/NIN and bank-account data using `PII_ENCRYPTION_KEY`.
- Backend eligibility checks for restricted financial actions.
- Role-based admin authorization, RLS and audit records.

## Environment configuration

Copy `.env.example` to `.env.local` and configure the values in your local environment or deployment secret store. Do not commit `.env.local` or expose server-only credentials.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser/server | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser/server | Supabase publishable key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Privileged KYC, ledger, admin and webhook database operations. Never expose to a browser. |
| `DOJAH_APP_ID` | Server only | Dojah application ID used by the authenticated widget bootstrap. |
| `NEXT_PUBLIC_DOJAH_PUBLIC_KEY` | Browser | Dojah public key for EasyOnboard. |
| `NEXT_PUBLIC_DOJAH_WIDGET_ID` | Browser/server | EasyOnboard widget ID or full widget URL. |
| `DOJAH_SECRET_KEY` | Server only | Dojah API access and webhook verification. |
| `DOJAH_ENVIRONMENT` | Server only | `sandbox` or `live`. |
| `DOJAH_BASE_URL` | Server only | Provider API base URL; sandbox default is `https://sandbox.dojah.io`. |
| `DOJAH_STATUS_PATH` | Server only | Dojah authoritative status endpoint path. |
| `DOJAH_EASYONBOARD_TEST_MODE` | Server only | Enables the BVN/NIN fallback flow for widget sandbox testing. |
| `DOJAH_LIVENESS_REQUIRED` | Server only | Requires provider-confirmed active liveness before approval. |
| `DOJAH_FACE_MATCH_MIN_SCORE` | Server only | Configured minimum face-match score. |
| `PII_ENCRYPTION_KEY` | Server only | Base64-encoded 32-byte AES-256-GCM key for encrypted identity and bank-account data. |
| `PAYSTACK_SECRET_KEY` | Server only | Paystack API secret; use a test key in sandbox. |
| `PAYSTACK_WEBHOOK_SECRET` | Server only | Paystack webhook HMAC secret; may fall back to the secret API key. |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Browser | Optional Paystack public key for provider UI integrations. |
| `RESEND_API_KEY` | Server only | Resend transactional email API key. |
| `RESEND_FROM_EMAIL` | Server only | Sender address on a domain verified in Resend. |
| `CRON_SECRET` | Server only / GitHub secret | Bearer token protecting `/api/cron/tick`. |
| `ADMIN_PAYIN_SIMULATOR_ENABLED` | Server only | Enables internal sandbox/demo admin pay-ins. The simulator refuses a `sk_live_` Paystack key. Keep disabled in production. |
| `NEXT_PUBLIC_APP_URL` | Browser/server | Public application origin used for redirects and absolute URLs where configured. |
| `PAYSPLIT_BASE_URL` | GitHub Actions variable | Public application URL called by the scheduled workflow. |

### Email delivery configuration

PaySplit uses two distinct email paths:

1. **Application transactional emails** are sent by the application through the Resend API using `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. The sender must be an address on a domain verified in Resend. Resend's `onboarding@resend.dev` test sender is restricted to the account owner's verified recipient during testing and is not a production sender for all PaySplit users.
2. **Supabase Auth emails** (such as signup confirmation and password reset) are sent by Supabase Auth. To send these through Resend and use a PaySplit sender identity, configure Supabase Custom SMTP with Resend's SMTP credentials and a sender address on the verified domain. Configuring the Resend API key in the application does not automatically configure Supabase Auth SMTP.

In Resend, verify the sending domain and publish the DNS records it provides. In Supabase Auth SMTP settings, use Resend's SMTP host (`smtp.resend.com`), username (`resend`), and the Resend API key as the SMTP password; use the verified sender address and a sender name such as `PaySplit`. Keep API keys in secret settings only. Consult the provider dashboards for current account-specific settings and requirements.

## Local development

### Prerequisites

- Node.js version supported by the installed Next.js 15 release.
- npm.
- A Supabase project.
- Sandbox credentials for Dojah and Paystack for provider-dependent flows.
- A generated `PII_ENCRYPTION_KEY` for local use.

### Setup

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and configure the Supabase URL, publishable key, service-role key, Dojah sandbox credentials, Paystack test credentials and PII encryption key.
3. In the Supabase SQL Editor, apply migrations `0001_initial_schema.sql` through `0008_stage5_admin_tools.sql` in numeric order. The migrations are additive; do not drop existing tables as part of setup.
4. In Supabase Authentication URL configuration, allow the local callback URL `http://localhost:3000/auth/callback`. Enable email confirmation if required for the environment.
5. Install dependencies and start the development server:

```bash
npm install
npm run dev
```

6. Open `http://localhost:3000/signup`, register and complete email verification.
7. Sign in and continue onboarding.

## Sandbox demonstration

1. Use Dojah sandbox credentials, a configured EasyOnboard app/widget and Paystack `sk_test_` credentials. Set `ADMIN_PAYIN_SIMULATOR_ENABLED=true` only in the controlled sandbox environment.
2. Register a customer, complete profile basics, launch EasyOnboard (or use the explicitly enabled fallback test mode), and wait for the signed Dojah webhook and authoritative provider status synchronization. Only provider-confirmed approval should satisfy the configured KYC gate.
3. Create Wallets, resolve and save a test Beneficiary, and configure split rules. The customer's account must satisfy the required eligibility checks before financial actions are available.
4. Promote a separate, controlled administrator account using the SQL below, then sign in as that administrator and open `/admin`.
5. Select an eligible sandbox customer, enter an NGN amount and optional stable reference, and use the admin simulator to exercise the internal test-pay-in workflow.
6. Review the salary payment, balanced ledger entries, split execution/items, notification and admin audit log in Supabase and the customer transaction history. Re-submit the same reference to verify idempotency; reusing it with different details should return a conflict.
7. Configure provider webhook URLs and GitHub Actions `PAYSPLIT_BASE_URL`/`CRON_SECRET` for webhook and scheduled-job sandbox tests.

The admin simulator records an explicitly marked internal test payment. It does **not** call Paystack, prove provider settlement, or replace end-to-end testing of a real Paystack pay-in. Keep it disabled outside controlled sandbox/demo use.

### Promote a trusted administrator

Only promote an account controlled by the operating team. The `profiles` table intentionally does not store email; the statement joins the corresponding Supabase Auth user:

```sql
UPDATE public.profiles AS p
SET role = 'admin'
FROM auth.users AS u
WHERE u.id = p.id
  AND u.email = 'admin@example.com';
```

The admin portal is available at `/admin`. Admin pages and `/api/admin/*` verify `profiles.role = 'admin'` on the server. Admin user-detail access and test pay-ins are recorded in `admin_audit_logs`.

## Production deployment considerations

- Configure production environment variables in Vercel, using separate sandbox and live credentials and never exposing server-only secrets through `NEXT_PUBLIC_` variables.
- Set `NEXT_PUBLIC_APP_URL` to the production origin and configure the exact production callback URL in Supabase Auth URL Configuration. Retain the localhost callback only for local development.
- Configure Supabase Auth SMTP through Resend if PaySplit-branded confirmation and password-reset emails are required. Configure the application Resend sender separately for transactional notifications.
- Verify the sender domain in Resend before using it for customer delivery.
- Register and verify Paystack and Dojah webhook endpoints and confirm signatures, event types and provider status semantics.
- Confirm Paystack account eligibility and the exact virtual-account, pay-in, settlement, transfer, fee and limit capabilities enabled for the merchant account.
- Confirm Dojah EasyOnboard configuration, identity coverage and liveness callback behavior for the launch market.
- Configure GitHub Actions `PAYSPLIT_BASE_URL` and `CRON_SECRET`; verify the scheduled workflow and retry behavior.
- Apply all database migrations in order and review RLS policies, RPC permissions, backups and recovery procedures.
- Complete provider-sandbox integration tests, end-to-end tests, security review, operational monitoring and applicable legal/compliance review before live financial activity.

### Provider and operational boundaries

Provider credentials and code integrations do not, by themselves, establish provider approval, product availability, settlement guarantees or regulatory authorization. Dedicated virtual account provisioning, incoming salary identification, available-funds semantics, outbound transfers and Wallet-to-salary movement depend on the actual provider products and approved operating model. The expected salary date is informational; it does not independently trigger a split.

## Commands

```bash
npm run dev       # Start local development
npm run typecheck # Run TypeScript checks
npm run lint      # Run ESLint
npm test          # Run Vitest suite
npm run build     # Create a production build
```

## Repository guide

- `src/app/` — application routes, pages and API route handlers.
- `src/components/` — reusable UI components and product screens.
- `src/lib/domain/` — core financial and split-domain logic.
- `supabase/` — database migrations and Supabase configuration.
- `docs/` — product PRD and technical/provider documentation.
- `design-reference/` — supplied Figma export screens used as the web UI reference.
- `openapi.yaml` — OpenAPI 3.1 API contract.

## Product requirements and design references

- [PaySplit PRD v1.2](./docs/PaySplit_PRD_v1.2.docx) — product goals, scope, user journeys, functional requirements, acceptance criteria and Definition of Done.
- [Architecture and tool-choice rationale](./docs/TOOL_CHOICE_WRITEUP.md) — deeper explanation of the stack and provider boundaries.
- `design-reference/` — supplied Figma reference exports for authentication, dashboard, profile/KYC, salary partition/rules, Wallets, Beneficiaries, transaction history and notifications/settings design parity.

## Support & Contact Disclaimer

> **Notice:** The customer support details and contact form shown on the `/contact` page (including `support@paysplit.ng` and form submissions) are **placeholder/demo interfaces only** in this version of PaySplit. They are not connected to a live support inbox or ticketing service yet, and messages submitted through the form will not receive a response.

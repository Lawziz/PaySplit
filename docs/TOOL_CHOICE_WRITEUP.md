# PaySplit Architecture and Tool Choices

## Next.js 15 App Router and TypeScript

Next.js 15 provides a single TypeScript application surface for authenticated server-rendered pages, client-side interactive forms, and server route handlers. Server Components keep privileged reads and provider credentials out of browser bundles; Route Handlers provide explicit HTTP boundaries for profile, KYC, ledger-adjacent workflows, webhooks, admin operations, and scheduled jobs. TypeScript contracts keep normalized provider responses and integer-kobo values consistent across those boundaries.

The browser is not authoritative for money movement or verification. Sensitive state changes are validated in server handlers and database functions. Supabase Auth owns registration and session management; the application uses the authenticated session for customer routes and checks the database role again for admin routes.

## Supabase PostgreSQL, double-entry ledger and RLS

PostgreSQL is the source of truth for profiles, salary accounts, payments, split rules, and ledger history. Money is stored as integer kobo. Each posted movement goes through a database transaction that validates balanced debit/credit entries and uses a unique reference as its idempotency key. Account balances are derived by aggregating ledger entries rather than maintaining a mutable balance column as the financial authority.

Row Level Security limits customer reads and writes to their own records. Financial writes, provider event processing, KYC PII access, and administrator aggregation use server-only service-role clients or narrowly granted security-definer functions. The service-role key must never be shipped to a browser. Migrations are additive and must be applied in order before enabling the associated features.

## Paystack

Paystack is the payment-provider adapter for Nigerian bank resolution, dedicated virtual accounts, pay-in verification, recipient setup, transfers, transfer verification and signed webhook events. Provider status is verified server-side before confirming a salary payment or settling an outbound transfer. Paystack's HMAC-SHA512 signature authenticates webhook payloads; a unique provider-event key and processing claim prevent duplicate webhook deliveries from repeating financial work.

Dedicated virtual-account and sandbox capabilities depend on the merchant account and Paystack product configuration. Confirm the account's DVA eligibility, settlement semantics, webhook events, limits and transfer behavior in the Paystack dashboard before enabling live movement. The admin test-pay-in simulator is a separate internal sandbox tool: it posts a clearly marked `admin_test` salary payment and ledger movement, does not call Paystack, and refuses operation when the configured API key is live.

## Dojah EasyOnboard

Dojah EasyOnboard handles Nigerian BVN-or-NIN capture, active liveness and face matching in the provider-controlled widget. The browser loads the official widget script and supplies only the app ID, public key, normalized widget ID, user metadata and a server-issued reference. The server persists that reference before the widget launches.

Widget callbacks are treated as user-interface signals, not proof of approval. The Dojah webhook signature is checked, events are deduplicated, and the server queries Dojah for authoritative identity and liveness state before updating KYC. BVN/NIN values are encrypted at rest with the configured AES-256-GCM key, masked for display and never written to logs. Face match alone does not satisfy active-liveness requirements. The BVN/NIN fallback path is limited to configured sandbox use and enforces selection of one identifier.

## Resend

Resend provides transactional email delivery for verification, salary pay-in, split execution and beneficiary transfer events. In-app notifications and an email outbox are persisted with unique event keys. A database claim/lease controls retries and a stable Resend idempotency key prevents a network retry from creating a second email for the same event. Configure a verified sender domain before enabling delivery.

## Vercel and GitHub Actions

Vercel is the deployment target for the Next.js application and its request-driven server handlers. GitHub Actions invokes the secured `/api/cron/tick` endpoint on a schedule for pay-cycle processing, transfer reconciliation and email retry work. This separates recurring scheduling from application instances that may scale to zero. The workflow sends `Authorization: Bearer <CRON_SECRET>`; configure the matching GitHub secret and the `PAYSPLIT_BASE_URL` repository variable.

Protect production environment variables with the hosting platform's secret store, keep test and live provider credentials isolated, and verify webhook, cron, backup and recovery configuration before processing real funds.

# PaySplit Nigeria KYC — Dojah setup

## Implemented in this codebase

- User selects exactly one Nigerian identity type: BVN or NIN.
- `POST /api/kyc/start` creates a server-issued reference and starts the EasyOnboard browser widget; `/api/kyc/status` polls server-owned verification state.
- If the widget ID/public key is unset or `DOJAH_EASYONBOARD_TEST_MODE=true`, the UI uses the server-side BVN/NIN lookup and selfie fallback.
- BVN and NIN are validated as 11 digits before any provider request.
- The user must explicitly consent before submission. The consent version and timestamp are stored.
- Dojah is called from server routes only. `Authorization` and `AppId` are never exposed to the browser.
- Provider identity data is compared with the first and last names on the PaySplit profile. Missing provider name fields or a mismatch sends the case to `pending_review`; it does not silently approve.
- The identifier is encrypted with AES-256-GCM before storage. Only a masked form is returned to the UI. The full identifier is decrypted only in the server face-match request.
- Camera access is requested by the browser. Permission denial, missing camera, capture failure, provider outage, invalid ID, not-found, throttling and mismatch errors receive user-facing messages.
- Selfie image bytes are not stored in PaySplit's database. They are sent to Dojah over HTTPS and discarded after the request.
- All KYC state writes use the Supabase service-role client after the user is authenticated. Customers can read their own status but cannot write verification status or KYC records directly.
- A Dojah webhook is signature-checked, deduplicated and followed by a server-side provider status lookup. Only provider-confirmed identity and liveness together can approve the profile and trigger salary-account provisioning.
- Identity and face verification attempts are auditable and daily attempts are rate limited.

## Required environment

```env
DOJAH_ENVIRONMENT=sandbox
DOJAH_BASE_URL=https://sandbox.dojah.io
DOJAH_SECRET_KEY=your_sandbox_secret
DOJAH_APP_ID=your_sandbox_app_id
NEXT_PUBLIC_DOJAH_PUBLIC_KEY=your_sandbox_public_key
NEXT_PUBLIC_DOJAH_WIDGET_ID=your_widget_id
DOJAH_STATUS_PATH=/api/v1/kyc/status
DOJAH_EASYONBOARD_TEST_MODE=false
DOJAH_LIVENESS_REQUIRED=true
DOJAH_FACE_MATCH_MIN_SCORE=80
SUPABASE_SERVICE_ROLE_KEY=your_server_only_service_role_key
PII_ENCRYPTION_KEY=base64_encoded_32_byte_key
```

Generate an encryption key once and keep it stable. Do not regenerate it after storing encrypted identifiers unless you first decrypt and re-encrypt all existing records with a controlled key-rotation procedure:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Never commit `.env.local`, put the service-role key in a `NEXT_PUBLIC_` variable, log BVN/NIN values, or copy production identifiers into test environments.

## Supabase migration

Run these files in order in Supabase SQL Editor:

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_kyc_verification.sql`
3. `supabase/migrations/0003_provider_kyc_salary_accounts.sql`

The KYC migrations add encrypted verification records, read-only user RLS, server-issued widget references, and a system actor for automated audit entries. Profile update grants prevent a customer from self-approving KYC or changing their role.

## Provider endpoints used

- BVN lookup: `GET /api/v1/kyc/bvn?bvn=...`
- NIN lookup: `GET /api/v1/kyc/nin?nin=...`
- BVN selfie match: `POST /v1/kyc/bvn/verify`
- NIN selfie match: `POST /api/v1/kyc/nin/verify`
- Verification status: configure `DOJAH_STATUS_PATH` to the status endpoint documented for the active Dojah account. The default is `/api/v1/kyc/status`.

Headers are `Authorization: <secret>` and `AppId: <app id>`. Do not prefix the secret with `Bearer` unless Dojah's account-specific documentation explicitly requires it.

## Important liveness distinction

The selfie endpoints above are face-to-identity matching endpoints. A still selfie match is **not proof of active liveness**. The UI therefore does not claim liveness has passed. With `DOJAH_LIVENESS_REQUIRED=true` (the safe default), a successful face match moves the user to `pending_review`, and the account remains restricted until the approved Dojah EasyOnboard liveness workflow and its authenticated result callback are configured and integrated. Do not change this flag to `false` unless the product/compliance owner has confirmed that active liveness is not required for the applicable flow and jurisdiction.

Dojah's EasyOnboard flow must be configured in the Dojah dashboard to include the required liveness checks (for example, blink, smile and head movement where available). Configure the callback to `/api/webhooks/dojah` and confirm the account's signature header/encoding and status endpoint in Dojah's current documentation. The handler accepts HMAC-SHA256 hex or Base64 signatures in `x-dojah-signature`, `x-signature`, or `x-webhook-signature`, keyed with `DOJAH_SECRET_KEY`. No browser callback is trusted as approval.

## Sandbox and production checklist

1. Confirm the account is enabled for BVN lookup, NIN lookup and selfie BVN/NIN verification.
2. Confirm the sandbox and production endpoints and credentials from the Dojah dashboard.
3. Test invalid format, no match, provider 401/402/404/424/429/5xx, timeout and retry scenarios.
4. Test name mismatch and provider responses with missing name fields; both must remain unapproved.
5. Test camera denial, unavailable camera, poor lighting, mismatch and retry.
6. Confirm whether active liveness is mandatory for PaySplit's operating model and configure EasyOnboard accordingly.
7. Verify the authenticated provider callback contract and signature scheme before adding any automatic liveness approval route.
8. Complete privacy notice, consent wording, retention/deletion policy and compliance review before production use.

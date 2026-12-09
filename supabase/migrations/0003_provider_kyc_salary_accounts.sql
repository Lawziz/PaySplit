-- Add server-issued references and permit widget-first KYC sessions that contain
-- no identity number until the provider returns an authoritative result.
alter table public.kyc_verifications
  alter column identity_type drop not null,
  alter column identifier_ciphertext drop not null,
  alter column identifier_masked drop not null,
  alter column consent_version drop not null,
  alter column consented_at drop not null;

alter table public.kyc_verifications
  drop constraint if exists kyc_verifications_identity_type_check;
alter table public.kyc_verifications
  add constraint kyc_verifications_identity_type_check
  check (identity_type is null or identity_type in ('bvn', 'nin'));

alter table public.kyc_verifications add column if not exists reference_id text;
create unique index if not exists kyc_verifications_reference_id_idx
  on public.kyc_verifications(reference_id) where reference_id is not null;
create unique index if not exists kyc_verifications_provider_reference_idx
  on public.kyc_verifications(provider_reference) where provider_reference is not null;

alter table public.salary_accounts add column if not exists provider_reference text;

-- Automated provider callbacks need a system actor as well as admin actors.
alter table public.admin_audit_logs alter column admin_user_id drop not null;
alter table public.admin_audit_logs
  add column if not exists actor_type text not null default 'admin'
  check (actor_type in ('admin', 'system'));

-- Sensitive identity data is encrypted by the application before it reaches this table.
-- Raw provider payloads, BVN/NIN values and biometric images are never persisted here.
create table if not exists public.kyc_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  identity_type text not null check (identity_type in ('bvn','nin')),
  identifier_ciphertext text not null,
  identifier_masked text not null,
  consent_version text not null,
  consented_at timestamptz not null,
  identity_status text not null default 'pending' check (identity_status in ('pending','verified','failed','action_required')),
  face_status text not null default 'not_started' check (face_status in ('not_started','pending','verified','failed','pending_review')),
  liveness_status text not null default 'not_started' check (liveness_status in ('not_started','pending','verified','failed','pending_review','not_required')),
  overall_status public.kyc_status not null default 'in_progress',
  provider_reference text,
  failure_code text,
  failure_message text,
  attempt_count integer not null default 1 check (attempt_count > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kyc_verifications_user_created_idx on public.kyc_verifications(user_id, created_at desc);
alter table public.kyc_verifications enable row level security;
drop policy if exists "kyc read own" on public.kyc_verifications;
create policy "kyc read own" on public.kyc_verifications for select to authenticated using(user_id = auth.uid());
revoke insert, update, delete on public.kyc_verifications from anon, authenticated;

grant select on public.kyc_verifications to authenticated;

-- Customers may update contact/profile fields, but not identity or eligibility decisions.
revoke update on public.profiles from authenticated;
grant update (first_name, last_name, country, phone, expected_salary_day, updated_at) on public.profiles to authenticated;

create table if not exists public.kyc_audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  verification_id uuid references public.kyc_verifications(id) on delete set null,
  event_type text not null,
  status text not null,
  detail_code text,
  created_at timestamptz not null default now()
);
alter table public.kyc_audit_events enable row level security;
create policy "kyc audit read own" on public.kyc_audit_events for select to authenticated using(user_id = auth.uid());
revoke insert, update, delete on public.kyc_audit_events from anon, authenticated;
grant select on public.kyc_audit_events to authenticated;

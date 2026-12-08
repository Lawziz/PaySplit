-- PaySplit v1.2 foundation. Amounts are stored in integer kobo.
create extension if not exists pgcrypto;

create type public.user_role as enum ('customer','admin');
create type public.kyc_status as enum ('not_started','in_progress','pending_review','action_required','approved','rejected','reverification_required');
create type public.transaction_status as enum ('pending','processing','successful','failed','reversed','uncertain');
create type public.destination_type as enum ('wallet','beneficiary');
create type public.allocation_method as enum ('fixed','percentage');
create type public.rule_status as enum ('draft','active','paused','archived');
create type public.split_status as enum ('pending','successful','partially_completed','failed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text, last_name text, country char(2) default 'NG', phone text,
  role public.user_role not null default 'customer',
  kyc_status public.kyc_status not null default 'not_started',
  expected_salary_day smallint check (expected_salary_day between 1 and 31),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.salary_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id),
  provider text not null, provider_account_id text unique,
  bank_name text, account_name text, account_number text,
  currency char(3) not null default 'NGN',
  status text not null default 'provisioning',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  name text not null check (length(name) between 1 and 60),
  category text not null, description text,
  target_kobo bigint check (target_kobo is null or target_kobo > 0),
  balance_kobo bigint not null default 0 check (balance_kobo >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index wallets_user_idx on public.wallets(user_id, created_at desc);

create table public.beneficiaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  name text not null, category text not null, bank_name text not null, bank_code text not null,
  account_number_encrypted text, account_number_masked text not null,
  narration text, verification_status text not null default 'unverified',
  archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index beneficiaries_user_idx on public.beneficiaries(user_id, created_at desc);

create table public.split_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  name text not null,
  destination_type public.destination_type not null,
  destination_id uuid not null,
  allocation_method public.allocation_method not null,
  allocation_value numeric(18,2) not null check (allocation_value > 0),
  priority smallint not null check (priority between 1 and 10),
  status public.rule_status not null default 'draft',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(user_id, destination_type, destination_id)
);
create index split_rules_execution_order on public.split_rules(user_id, priority, created_at);

create table public.salary_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  salary_account_id uuid not null references public.salary_accounts(id),
  provider text not null, provider_reference text not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  currency char(3) not null default 'NGN',
  status public.transaction_status not null default 'pending',
  confirmed_at timestamptz, raw_event jsonb,
  created_at timestamptz not null default now(),
  unique(provider, provider_reference)
);

create table public.split_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  salary_payment_id uuid references public.salary_payments(id),
  execution_reference text not null unique,
  execution_type text not null check (execution_type in ('automatic','manual','admin_test')),
  original_salary_kobo bigint not null check (original_salary_kobo >= 0),
  total_allocated_kobo bigint not null default 0,
  remaining_kobo bigint not null default 0,
  status public.split_status not null default 'pending',
  created_at timestamptz not null default now()
);
create unique index one_auto_execution_per_salary on public.split_executions(salary_payment_id)
  where salary_payment_id is not null and execution_type='automatic';

create table public.split_execution_items (
  id uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.split_executions(id),
  rule_id uuid references public.split_rules(id),
  destination_type public.destination_type not null,
  destination_id uuid not null,
  requested_kobo bigint not null,
  available_kobo bigint not null,
  allocated_kobo bigint not null default 0,
  status text not null check (status in ('allocated','skipped','pending','failed')),
  reason text,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  reference text not null unique,
  type text not null check (type in ('salary_received','wallet_allocation','beneficiary_transfer','wallet_to_salary','fee','refund','reversal')),
  description text, amount_kobo bigint not null check (amount_kobo >= 0),
  currency char(3) not null default 'NGN',
  status public.transaction_status not null default 'pending',
  provider text, provider_reference text,
  split_execution_id uuid references public.split_executions(id),
  source_reference text, metadata jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index transactions_user_date_idx on public.transactions(user_id, created_at desc);

create table public.ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id),
  account_code text not null,
  account_type text not null check (account_type in ('asset','liability','income','expense','equity')),
  currency char(3) not null default 'NGN',
  created_at timestamptz not null default now(),
  unique(user_id, account_code, currency)
);
create table public.ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null unique references public.transactions(id),
  reference text not null unique,
  description text,
  posted_at timestamptz not null default now()
);
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  ledger_transaction_id uuid not null references public.ledger_transactions(id),
  ledger_account_id uuid not null references public.ledger_accounts(id),
  direction text not null check (direction in ('debit','credit')),
  amount_kobo bigint not null check (amount_kobo > 0),
  created_at timestamptz not null default now()
);
create index ledger_entries_transaction_idx on public.ledger_entries(ledger_transaction_id);

create table public.provider_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null, provider_event_id text not null,
  event_type text not null, signature_verified boolean not null default false,
  processing_status text not null default 'received',
  payload jsonb not null,
  received_at timestamptz not null default now(), processed_at timestamptz,
  unique(provider, provider_event_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  event_key text not null, title text not null, body text not null,
  read_at timestamptz, created_at timestamptz not null default now(),
  unique(user_id,event_key)
);

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.profiles(id),
  action text not null, target_type text, target_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Automatically create profile row for each auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, first_name, last_name)
  values (new.id, new.raw_user_meta_data->>'first_name', new.raw_user_meta_data->>'last_name')
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Enable RLS on all customer and financial tables.
alter table public.profiles enable row level security;
alter table public.salary_accounts enable row level security;
alter table public.wallets enable row level security;
alter table public.beneficiaries enable row level security;
alter table public.split_rules enable row level security;
alter table public.salary_payments enable row level security;
alter table public.split_executions enable row level security;
alter table public.split_execution_items enable row level security;
alter table public.transactions enable row level security;
alter table public.ledger_accounts enable row level security;
alter table public.ledger_transactions enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.provider_events enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Users can read/update their own profile; role is never updateable by customer policy.
create policy "profile select own or admin" on public.profiles for select to authenticated
using (id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "profile update own" on public.profiles for update to authenticated
using (id=auth.uid()) with check (id=auth.uid());

create policy "salary account own read" on public.salary_accounts for select to authenticated using(user_id=auth.uid());
create policy "wallet own all" on public.wallets for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy "beneficiary own all" on public.beneficiaries for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy "rules own all" on public.split_rules for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy "salary payments own read" on public.salary_payments for select to authenticated using(user_id=auth.uid());
create policy "split executions own read" on public.split_executions for select to authenticated using(user_id=auth.uid());
create policy "split items own read" on public.split_execution_items for select to authenticated
using(exists(select 1 from public.split_executions e where e.id=execution_id and e.user_id=auth.uid()));
create policy "transactions own read" on public.transactions for select to authenticated using(user_id=auth.uid());
create policy "notifications own read/update" on public.notifications for select to authenticated using(user_id=auth.uid());
create policy "notifications own update" on public.notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- No client-side insert/update/delete policies for ledger, payment records, provider events or admin audit.
-- Server-side service role / reviewed SECURITY DEFINER functions must post balanced ledger entries.
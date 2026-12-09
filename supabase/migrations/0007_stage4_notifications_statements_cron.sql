alter table public.notifications
  add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.provider_events
  add column if not exists processing_started_at timestamptz;
create index if not exists provider_events_processing_idx
  on public.provider_events(processing_status, processing_started_at);

alter table public.split_executions
  drop constraint if exists split_executions_execution_type_check;
alter table public.split_executions
  add constraint split_executions_execution_type_check
  check (execution_type in ('automatic','manual','scheduled','admin_test'));

create table if not exists public.notification_email_deliveries (
  event_key text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  recipient_email text not null,
  subject text not null,
  html_body text not null,
  text_body text not null,
  status text not null default 'pending'
    check (status in ('pending','sending','sent','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  lease_expires_at timestamptz,
  resend_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists notification_email_deliveries_retry_idx
  on public.notification_email_deliveries(status, lease_expires_at, created_at);
alter table public.notification_email_deliveries enable row level security;
revoke all on public.notification_email_deliveries from public, anon, authenticated;

create or replace function public.claim_notification_email(p_event_key text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claimed boolean := false;
begin
  update public.notification_email_deliveries
     set status = 'sending',
         attempt_count = attempt_count + 1,
         lease_expires_at = now() + interval '5 minutes',
         last_error = null,
         updated_at = now()
   where event_key = p_event_key
     and status <> 'sent'
     and (
       status in ('pending','failed')
       or (status = 'sending' and lease_expires_at < now())
     )
  returning true into v_claimed;
  return coalesce(v_claimed, false);
end;
$$;
revoke all on function public.claim_notification_email(text) from public, anon, authenticated;
grant execute on function public.claim_notification_email(text) to service_role;

create table if not exists public.pay_cycle_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  run_date date not null,
  status text not null default 'pending'
    check (status in ('pending','processing','completed','skipped','failed')),
  execution_id uuid references public.split_executions(id),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  lease_expires_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, run_date)
);
create index if not exists pay_cycle_runs_pending_idx
  on public.pay_cycle_runs(status, run_date, lease_expires_at);
alter table public.pay_cycle_runs enable row level security;
revoke all on public.pay_cycle_runs from public, anon, authenticated;

create or replace function public.claim_pay_cycle_run(p_user_id uuid, p_run_date date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
begin
  update public.pay_cycle_runs
     set status = 'processing',
         attempt_count = attempt_count + 1,
         lease_expires_at = now() + interval '10 minutes',
         last_error = null,
         updated_at = now()
   where user_id = p_user_id
     and run_date = p_run_date
     and (
       status in ('pending','failed')
       or (status = 'processing' and lease_expires_at < now())
     )
  returning id into v_run_id;
  return v_run_id;
end;
$$;
revoke all on function public.claim_pay_cycle_run(uuid,date) from public, anon, authenticated;
grant execute on function public.claim_pay_cycle_run(uuid,date) to service_role;

create or replace function public.claim_split_execution(
  p_user_id uuid,
  p_execution_reference text,
  p_execution_type text,
  p_salary_payment_id uuid,
  p_original_salary_kobo bigint,
  p_available_kobo bigint
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_execution_id uuid;
  v_existing_user uuid;
  v_existing_type text;
  v_existing_payment uuid;
  v_existing_status public.split_status;
begin
  if p_user_id is null or p_execution_reference is null or length(p_execution_reference) = 0 then
    raise exception 'Execution user and reference are required.';
  end if;
  if p_execution_type not in ('automatic','manual','scheduled') or p_original_salary_kobo < 0 or p_available_kobo < 0 then
    raise exception 'Invalid split execution input.';
  end if;
  if (p_execution_type = 'automatic' and p_salary_payment_id is null)
     or (p_execution_type <> 'automatic' and p_salary_payment_id is not null) then
    raise exception 'Salary payment reference does not match execution type.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 1));
  delete from public.split_execution_claims
   where user_id = p_user_id
     and acquired_at < now() - interval '10 minutes';
  select id, user_id, execution_type, salary_payment_id, status
    into v_execution_id, v_existing_user, v_existing_type, v_existing_payment, v_existing_status
    from public.split_executions
   where execution_reference = p_execution_reference;
  if found then
    if v_existing_user <> p_user_id or v_existing_type <> p_execution_type
       or v_existing_payment is distinct from p_salary_payment_id then
      raise exception 'Execution idempotency reference was reused with different input.';
    end if;
    if v_existing_status = 'pending' then
      if exists(select 1 from public.split_execution_claims where execution_id = v_execution_id) then
        raise exception 'SPLIT_EXECUTION_IN_PROGRESS' using errcode = '55P03';
      end if;
      insert into public.split_execution_claims(user_id, execution_id) values (p_user_id, v_execution_id);
    end if;
    return v_execution_id;
  end if;

  if p_execution_type = 'automatic' then
    select id, status into v_execution_id, v_existing_status
      from public.split_executions
     where salary_payment_id = p_salary_payment_id and execution_type = 'automatic';
    if found then
      if v_existing_status = 'pending' then
        if exists(select 1 from public.split_execution_claims where execution_id = v_execution_id) then
          raise exception 'SPLIT_EXECUTION_IN_PROGRESS' using errcode = '55P03';
        end if;
        insert into public.split_execution_claims(user_id, execution_id) values (p_user_id, v_execution_id);
      end if;
      return v_execution_id;
    end if;
  end if;

  select execution_id into v_execution_id
    from public.split_execution_claims
   where user_id = p_user_id;
  if found then
    raise exception 'SPLIT_EXECUTION_IN_PROGRESS' using errcode = '55P03';
  end if;

  insert into public.split_executions(
    user_id, salary_payment_id, execution_reference, execution_type,
    original_salary_kobo, initial_available_kobo, total_allocated_kobo, remaining_kobo, status
  )
  values (
    p_user_id, p_salary_payment_id, p_execution_reference, p_execution_type,
    p_original_salary_kobo, p_available_kobo, 0, p_available_kobo, 'pending'
  )
  returning id into v_execution_id;
  insert into public.split_execution_claims(user_id, execution_id) values (p_user_id, v_execution_id);
  return v_execution_id;
end;
$$;
revoke all on function public.claim_split_execution(uuid,text,text,uuid,bigint,bigint) from public, anon, authenticated;
grant execute on function public.claim_split_execution(uuid,text,text,uuid,bigint,bigint) to service_role;

create or replace function public.get_user_ledger_statement(
  p_user_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_opening_balance bigint;
  v_closing_balance bigint;
  v_entries jsonb;
begin
  if p_user_id is null or p_from is null or p_to is null or p_from >= p_to then
    raise exception 'Invalid ledger statement range.';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and auth.uid() is distinct from p_user_id then
    raise exception 'Not authorized to read this ledger statement.';
  end if;

  with account_scope as (
    select id, account_code, account_type
      from public.ledger_accounts
     where user_id = p_user_id
       and currency = 'NGN'
       and (account_code = 'salary_account'
         or account_code = 'clearing:outbound'
         or account_code like 'wallet:%')
  )
  select coalesce(sum(
    case
      when account.account_type in ('asset','expense') and entry.direction = 'debit' then entry.amount_kobo
      when account.account_type in ('asset','expense') and entry.direction = 'credit' then -entry.amount_kobo
      when account.account_type not in ('asset','expense') and entry.direction = 'credit' then entry.amount_kobo
      else -entry.amount_kobo
    end
  ), 0)
    into v_opening_balance
    from public.ledger_entries entry
    join public.ledger_transactions ledger on ledger.id = entry.ledger_transaction_id
    join public.transactions txn on txn.id = ledger.transaction_id
    join account_scope account on account.id = entry.ledger_account_id
   where txn.user_id = p_user_id
     and txn.created_at < p_from;

  with account_scope as (
    select id, account_code, account_type
      from public.ledger_accounts
     where user_id = p_user_id
       and currency = 'NGN'
       and (account_code = 'salary_account'
         or account_code = 'clearing:outbound'
         or account_code like 'wallet:%')
  ),
  transaction_deltas as (
    select txn.id,
           txn.reference,
           txn.type,
           txn.status,
           txn.description,
           txn.amount_kobo,
           txn.provider,
           txn.provider_reference,
           txn.metadata,
           txn.created_at,
           sum(
             case
               when account.account_type in ('asset','expense') and entry.direction = 'debit' then entry.amount_kobo
               when account.account_type in ('asset','expense') and entry.direction = 'credit' then -entry.amount_kobo
               when account.account_type not in ('asset','expense') and entry.direction = 'credit' then entry.amount_kobo
               else -entry.amount_kobo
             end
           )::bigint as net_change_kobo
      from public.ledger_entries entry
      join public.ledger_transactions ledger on ledger.id = entry.ledger_transaction_id
      join public.transactions txn on txn.id = ledger.transaction_id
      join account_scope account on account.id = entry.ledger_account_id
     where txn.user_id = p_user_id
       and txn.created_at >= p_from
       and txn.created_at < p_to
     group by txn.id
  ),
  ordered_deltas as (
    select transaction_deltas.*,
           (v_opening_balance + sum(net_change_kobo) over (
             order by created_at, id rows between unbounded preceding and current row
           ))::bigint as balance_after_kobo
      from transaction_deltas
  )
  select coalesce(sum(net_change_kobo), 0)::bigint,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', id,
           'reference', reference,
           'type', type,
           'status', status,
           'description', description,
           'amount_kobo', amount_kobo::text,
           'provider', provider,
           'provider_reference', provider_reference,
           'metadata', metadata,
           'created_at', created_at,
           'net_change_kobo', net_change_kobo::text,
           'balance_after_kobo', balance_after_kobo::text
         ) order by created_at, id), '[]'::jsonb)
    into v_closing_balance, v_entries
    from ordered_deltas;

  v_closing_balance := v_opening_balance + v_closing_balance;
  return jsonb_build_object(
    'opening_balance_kobo', v_opening_balance::text,
    'closing_balance_kobo', v_closing_balance::text,
    'entries', v_entries
  );
end;
$$;
revoke all on function public.get_user_ledger_statement(uuid,timestamptz,timestamptz) from public, anon;
grant execute on function public.get_user_ledger_statement(uuid,timestamptz,timestamptz) to authenticated, service_role;

create or replace function public.get_user_beneficiary_transfer_total(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total numeric;
begin
  if p_user_id is null then raise exception 'User is required.'; end if;
  if coalesce(auth.role(), '') <> 'service_role' and auth.uid() is distinct from p_user_id then
    raise exception 'Not authorized to read beneficiary transfer totals.';
  end if;

  select coalesce(sum(
    case
      when txn.type = 'beneficiary_transfer'
           and txn.status = 'successful'
           and entry.direction = 'credit' then entry.amount_kobo
      when txn.type = 'reversal'
           and txn.status = 'reversed'
           and entry.direction = 'debit' then -entry.amount_kobo
      else 0
    end
  ), 0)
    into v_total
    from public.ledger_entries entry
    join public.ledger_transactions ledger on ledger.id = entry.ledger_transaction_id
    join public.transactions txn on txn.id = ledger.transaction_id
    join public.ledger_accounts account on account.id = entry.ledger_account_id
   where txn.user_id = p_user_id
     and account.user_id = p_user_id
     and account.account_code = 'funding:external'
     and account.currency = 'NGN';

  return v_total::text;
end;
$$;
revoke all on function public.get_user_beneficiary_transfer_total(uuid) from public, anon;
grant execute on function public.get_user_beneficiary_transfer_total(uuid) to authenticated, service_role;

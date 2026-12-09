alter table public.transactions
  drop constraint if exists transactions_type_check;
alter table public.transactions
  add constraint transactions_type_check
  check (type in ('salary_in','salary_received','wallet_allocation','beneficiary_transfer','wallet_to_salary','fee','refund','reversal'));

alter type public.split_status add value if not exists 'success';

alter table public.split_execution_items
  drop constraint if exists split_execution_items_status_check;
alter table public.split_execution_items
  add constraint split_execution_items_status_check
  check (status in ('allocated','success','skipped','pending','failed'));

alter table public.split_execution_items
  add column if not exists transfer_reference text,
  add column if not exists provider_reference text,
  add column if not exists transaction_id uuid references public.transactions(id) on delete set null,
  add column if not exists ledger_reference text,
  add column if not exists reconciled_at timestamptz,
  add column if not exists priority smallint not null default 1;
alter table public.split_executions
  add column if not exists initial_available_kobo bigint not null default 0
  check (initial_available_kobo >= 0);

create unique index if not exists split_execution_items_transfer_reference_idx
  on public.split_execution_items(transfer_reference) where transfer_reference is not null;
create unique index if not exists split_execution_items_execution_rule_idx
  on public.split_execution_items(execution_id, rule_id) where rule_id is not null;

alter table public.beneficiaries
  add column if not exists paystack_recipient_code text;
alter table public.salary_accounts
  add column if not exists provider_customer_reference text;
alter table public.split_rules
  add constraint split_rules_integer_kobo_values_check
  check (
    (allocation_method = 'fixed' and allocation_value = trunc(allocation_value))
    or (allocation_method = 'percentage' and allocation_value <= 100)
  ) not valid;

create table if not exists public.split_execution_claims (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  execution_id uuid not null unique references public.split_executions(id) on delete cascade,
  acquired_at timestamptz not null default now()
);
alter table public.split_execution_claims enable row level security;
revoke all on public.split_execution_claims from anon, authenticated;

create or replace function public.post_ledger_transaction(
  p_user_id uuid,
  p_reference text,
  p_type text,
  p_amount_kobo bigint,
  p_status text,
  p_description text,
  p_provider text,
  p_provider_reference text,
  p_split_execution_id uuid,
  p_source_reference text,
  p_metadata jsonb,
  p_entries jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transaction_id uuid;
  v_ledger_transaction_id uuid;
  v_existing_user uuid;
  v_existing_type text;
  v_existing_amount bigint;
  v_entry_count integer;
  v_debits numeric;
  v_credits numeric;
  v_entry record;
  v_account_id uuid;
  v_account_type text;
begin
  if p_user_id is null or p_reference is null or length(p_reference) = 0 or length(p_reference) > 200 then
    raise exception 'Invalid ledger transaction identity.';
  end if;
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'Ledger amount must be a positive integer number of kobo.';
  end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) < 2 then
    raise exception 'At least two ledger entries are required.';
  end if;

  select count(*),
         coalesce(sum(amount_kobo) filter (where direction = 'debit'), 0),
         coalesce(sum(amount_kobo) filter (where direction = 'credit'), 0)
    into v_entry_count, v_debits, v_credits
    from jsonb_to_recordset(p_entries) as line(
      account_code text,
      account_type text,
      direction text,
      amount_kobo bigint
    )
   where account_code is not null
     and account_type in ('asset','liability','income','expense','equity')
     and direction in ('debit','credit')
     and amount_kobo > 0;

  if v_entry_count <> jsonb_array_length(p_entries)
     or v_debits <> v_credits
     or v_debits <> p_amount_kobo then
    raise exception 'Ledger entries must be positive, balanced, and equal the transaction amount.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_reference, 0));

  select lt.id, t.id, t.user_id, t.type, t.amount_kobo
    into v_ledger_transaction_id, v_transaction_id, v_existing_user, v_existing_type, v_existing_amount
    from public.ledger_transactions lt
    join public.transactions t on t.id = lt.transaction_id
   where lt.reference = p_reference;
  if found then
    if v_existing_user <> p_user_id or v_existing_type <> p_type or v_existing_amount <> p_amount_kobo then
      raise exception 'Ledger idempotency reference was reused with different transaction data.';
    end if;
    return jsonb_build_object(
      'transaction_id', v_transaction_id,
      'ledger_transaction_id', v_ledger_transaction_id,
      'duplicate', true
    );
  end if;

  for v_entry in
    select distinct account_code, account_type
      from jsonb_to_recordset(p_entries) as line(
        account_code text,
        account_type text,
        direction text,
        amount_kobo bigint
      )
  loop
    insert into public.ledger_accounts(user_id, account_code, account_type, currency)
    values (p_user_id, v_entry.account_code, v_entry.account_type, 'NGN')
    on conflict (user_id, account_code, currency) do nothing;

    select id, account_type into v_account_id, v_account_type
      from public.ledger_accounts
     where user_id = p_user_id
       and account_code = v_entry.account_code
       and currency = 'NGN';
    if v_account_type <> v_entry.account_type then
      raise exception 'Ledger account type mismatch for account code %.', v_entry.account_code;
    end if;
  end loop;

  insert into public.transactions(
    user_id, reference, type, description, amount_kobo, currency, status,
    provider, provider_reference, split_execution_id, source_reference, metadata
  )
  values (
    p_user_id, p_reference, p_type, p_description, p_amount_kobo, 'NGN',
    p_status::public.transaction_status, p_provider, p_provider_reference,
    p_split_execution_id, p_source_reference, coalesce(p_metadata, '{}'::jsonb)
  )
  on conflict (reference) do nothing
  returning id into v_transaction_id;

  if v_transaction_id is null then
    select id, user_id, type, amount_kobo into v_transaction_id, v_existing_user, v_existing_type, v_existing_amount
      from public.transactions where reference = p_reference;
    if v_existing_user <> p_user_id or v_existing_type <> p_type or v_existing_amount <> p_amount_kobo then
      raise exception 'Transaction idempotency reference was reused with different transaction data.';
    end if;
  end if;

  insert into public.ledger_transactions(transaction_id, reference, description)
  values (v_transaction_id, p_reference, p_description)
  returning id into v_ledger_transaction_id;

  insert into public.ledger_entries(ledger_transaction_id, ledger_account_id, direction, amount_kobo)
  select v_ledger_transaction_id, account.id, line.direction, line.amount_kobo
    from jsonb_to_recordset(p_entries) as line(
      account_code text,
      account_type text,
      direction text,
      amount_kobo bigint
    )
    join public.ledger_accounts account
      on account.user_id = p_user_id
     and account.account_code = line.account_code
     and account.currency = 'NGN';

  return jsonb_build_object(
    'transaction_id', v_transaction_id,
    'ledger_transaction_id', v_ledger_transaction_id,
    'duplicate', false
  );
end;
$$;

create or replace function public.get_ledger_account_balance(
  p_user_id uuid,
  p_account_code text,
  p_currency char(3) default 'NGN'
)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  if auth.uid() is distinct from p_user_id and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized to read this ledger balance.';
  end if;
  select coalesce(sum(
    case
      when account.account_type in ('asset','expense') and entry.direction = 'debit' then entry.amount_kobo
      when account.account_type in ('asset','expense') and entry.direction = 'credit' then -entry.amount_kobo
      when account.account_type not in ('asset','expense') and entry.direction = 'credit' then entry.amount_kobo
      else -entry.amount_kobo
    end
  ), 0)::bigint
    into v_balance
    from public.ledger_accounts account
    left join public.ledger_entries entry on entry.ledger_account_id = account.id
   where account.user_id = p_user_id
     and account.account_code = p_account_code
     and account.currency = p_currency;
  return coalesce(v_balance, 0);
end;
$$;

create or replace function public.get_user_ledger_balances(
  p_user_id uuid,
  p_currency char(3) default 'NGN'
)
returns table(account_code text, balance_kobo bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is distinct from p_user_id and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not authorized to read these ledger balances.';
  end if;
  return query
    select account.account_code,
           coalesce(sum(
             case
               when account.account_type in ('asset','expense') and entry.direction = 'debit' then entry.amount_kobo
               when account.account_type in ('asset','expense') and entry.direction = 'credit' then -entry.amount_kobo
               when account.account_type not in ('asset','expense') and entry.direction = 'credit' then entry.amount_kobo
               else -entry.amount_kobo
             end
           ), 0)::bigint
      from public.ledger_accounts account
      left join public.ledger_entries entry on entry.ledger_account_id = account.id
     where account.user_id = p_user_id and account.currency = p_currency
     group by account.account_code;
end;
$$;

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
  if p_execution_type not in ('automatic','manual') or p_original_salary_kobo < 0 or p_available_kobo < 0 then
    raise exception 'Invalid split execution input.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 1));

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

  if p_execution_type = 'automatic' and p_salary_payment_id is not null then
    select id, status into v_execution_id, v_existing_status
      from public.split_executions
     where salary_payment_id = p_salary_payment_id
       and execution_type = 'automatic';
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

  insert into public.split_execution_claims(user_id, execution_id)
  values (p_user_id, v_execution_id);
  return v_execution_id;
end;
$$;

create or replace function public.finish_split_execution(
  p_execution_id uuid,
  p_status text,
  p_total_allocated_kobo bigint,
  p_remaining_kobo bigint,
  p_release_claim boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('success','partially_completed','pending','failed')
     or p_total_allocated_kobo < 0 or p_remaining_kobo < 0 then
    raise exception 'Invalid split execution result.';
  end if;
  update public.split_executions
     set status = p_status::public.split_status,
         total_allocated_kobo = p_total_allocated_kobo,
         remaining_kobo = p_remaining_kobo
   where id = p_execution_id;
  if not found then raise exception 'Split execution was not found.'; end if;
  if p_release_claim then
    delete from public.split_execution_claims where execution_id = p_execution_id;
  end if;
end;
$$;

create or replace function public.release_split_execution_claim(p_execution_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.split_execution_claims where execution_id = p_execution_id;
$$;

revoke all on function public.post_ledger_transaction(uuid,text,text,bigint,text,text,text,text,uuid,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.post_ledger_transaction(uuid,text,text,bigint,text,text,text,text,uuid,text,jsonb,jsonb) to service_role;

revoke all on function public.get_ledger_account_balance(uuid,text,char) from public, anon;
grant execute on function public.get_ledger_account_balance(uuid,text,char) to authenticated, service_role;
revoke all on function public.get_user_ledger_balances(uuid,char) from public, anon;
grant execute on function public.get_user_ledger_balances(uuid,char) to authenticated, service_role;

revoke all on function public.claim_split_execution(uuid,text,text,uuid,bigint,bigint) from public, anon, authenticated;
grant execute on function public.claim_split_execution(uuid,text,text,uuid,bigint,bigint) to service_role;
revoke all on function public.finish_split_execution(uuid,text,bigint,bigint,boolean) from public, anon, authenticated;
grant execute on function public.finish_split_execution(uuid,text,bigint,bigint,boolean) to service_role;
revoke all on function public.release_split_execution_claim(uuid) from public, anon, authenticated;
grant execute on function public.release_split_execution_claim(uuid) to service_role;

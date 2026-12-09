alter table public.wallets
  add column if not exists status text not null default 'active';
update public.wallets
   set status = case when archived_at is null then 'active' else 'archived' end;
alter table public.wallets
  add constraint wallets_status_check check (status in ('active','archived'));

alter table public.beneficiaries
  add column if not exists account_number_fingerprint text,
  add column if not exists account_name text;
create unique index if not exists beneficiaries_active_account_fingerprint_idx
  on public.beneficiaries(user_id, bank_code, account_number_fingerprint)
  where archived_at is null and account_number_fingerprint is not null;

alter table public.admin_audit_logs
  add column if not exists event_reference text;
create unique index if not exists admin_audit_logs_event_reference_idx
  on public.admin_audit_logs(event_reference);

alter table public.split_rules
  drop constraint if exists split_rules_user_id_destination_type_destination_id_key;
create unique index if not exists split_rules_one_wallet_destination_idx
  on public.split_rules(user_id, destination_id)
  where destination_type = 'wallet' and status <> 'archived';
create unique index if not exists split_rules_one_beneficiary_destination_idx
  on public.split_rules(user_id, destination_id)
  where destination_type = 'beneficiary' and status <> 'archived';

drop policy if exists "wallet own all" on public.wallets;
drop policy if exists "wallet own select" on public.wallets;
drop policy if exists "wallet own insert" on public.wallets;
drop policy if exists "wallet own update" on public.wallets;
revoke insert, update on public.wallets from authenticated;
grant insert (user_id, name, category, description, target_kobo) on public.wallets to authenticated;
create policy "wallet own select" on public.wallets
  for select to authenticated using (user_id = auth.uid());
create policy "wallet own insert" on public.wallets
  for insert to authenticated with check (user_id = auth.uid() and status = 'active' and archived_at is null);

drop policy if exists "beneficiary own all" on public.beneficiaries;
drop policy if exists "beneficiary own select" on public.beneficiaries;
drop policy if exists "beneficiary own insert" on public.beneficiaries;
revoke insert, update on public.beneficiaries from authenticated;
create policy "beneficiary own select" on public.beneficiaries
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "rules own all" on public.split_rules;
drop policy if exists "rules own select" on public.split_rules;
drop policy if exists "rules own insert" on public.split_rules;
drop policy if exists "rules own update" on public.split_rules;
revoke insert, update on public.split_rules from authenticated;
grant insert (user_id, name, destination_type, destination_id, allocation_method, allocation_value, priority) on public.split_rules to authenticated;
create policy "rules own select" on public.split_rules
  for select to authenticated using (user_id = auth.uid());
create policy "rules own insert" on public.split_rules
  for insert to authenticated with check (user_id = auth.uid() and status <> 'archived');

create or replace function public.post_wallet_to_salary(
  p_user_id uuid,
  p_wallet_id uuid,
  p_reference text,
  p_amount_kobo bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.wallets%rowtype;
  v_balance bigint;
  v_transaction_id uuid;
  v_ledger_transaction_id uuid;
  v_existing_user uuid;
  v_existing_type text;
  v_existing_amount bigint;
  v_result jsonb;
begin
  if p_user_id is null or p_wallet_id is null or p_reference is null
     or length(p_reference) = 0 or length(p_reference) > 200
     or p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'Invalid wallet transfer request.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_wallet_id::text, 3));
  select * into v_wallet
    from public.wallets
   where id = p_wallet_id and user_id = p_user_id
   for update;
  if not found then raise exception 'WALLET_NOT_FOUND'; end if;

  select lt.id, t.id, t.user_id, t.type, t.amount_kobo
    into v_ledger_transaction_id, v_transaction_id, v_existing_user, v_existing_type, v_existing_amount
    from public.ledger_transactions lt
    join public.transactions t on t.id = lt.transaction_id
   where lt.reference = p_reference;
  if found then
    if v_existing_user <> p_user_id or v_existing_type <> 'wallet_to_salary'
       or v_existing_amount <> p_amount_kobo then
      raise exception 'WALLET_TRANSFER_REFERENCE_REUSED';
    end if;
    return jsonb_build_object(
      'transaction_id', v_transaction_id,
      'ledger_transaction_id', v_ledger_transaction_id,
      'duplicate', true
    );
  end if;

  if v_wallet.status <> 'active' or v_wallet.archived_at is not null then
    raise exception 'WALLET_NOT_ACTIVE';
  end if;
  if not exists (
    select 1 from public.salary_accounts
     where user_id = p_user_id and status = 'active'
  ) then
    raise exception 'SALARY_ACCOUNT_NOT_ACTIVE';
  end if;

  v_balance := public.get_ledger_account_balance(p_user_id, 'wallet:' || p_wallet_id::text, 'NGN');
  if v_balance < p_amount_kobo then raise exception 'WALLET_INSUFFICIENT_FUNDS'; end if;

  v_result := public.post_ledger_transaction(
    p_user_id,
    p_reference,
    'wallet_to_salary',
    p_amount_kobo,
    'successful',
    'Wallet funds moved to salary account',
    null,
    null,
    null,
    p_wallet_id::text,
    jsonb_build_object('wallet_id', p_wallet_id),
    jsonb_build_array(
      jsonb_build_object(
        'account_code', 'wallet:' || p_wallet_id::text,
        'account_type', 'liability',
        'direction', 'debit',
        'amount_kobo', p_amount_kobo
      ),
      jsonb_build_object(
        'account_code', 'salary_account',
        'account_type', 'liability',
        'direction', 'credit',
        'amount_kobo', p_amount_kobo
      )
    )
  );
  insert into public.admin_audit_logs(
    admin_user_id, actor_type, action, target_type, target_id, metadata, event_reference
  )
  values (
    null,
    'system',
    'wallet_to_salary',
    'wallet',
    p_wallet_id::text,
    jsonb_build_object(
      'target_user_id', p_user_id,
      'amount_kobo', p_amount_kobo,
      'ledger_reference', p_reference
    ),
    p_reference
  )
  on conflict (event_reference) do nothing;
  return v_result;
end;
$$;

create or replace function public.set_wallet_state(
  p_user_id uuid,
  p_wallet_id uuid,
  p_status text,
  p_changes jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.wallets%rowtype;
  v_balance bigint;
  v_name text;
  v_description text;
  v_target_kobo bigint;
  v_category text;
  v_key text;
begin
  if p_user_id is null or p_wallet_id is null or p_status is null or p_status not in ('active','archived')
     or p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'Invalid wallet update.';
  end if;
  for v_key in select jsonb_object_keys(p_changes)
  loop
    if v_key not in ('name','description','targetKobo','category') then
      raise exception 'Unsupported wallet update field.';
    end if;
  end loop;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_wallet_id::text, 3));
  select * into v_wallet
    from public.wallets
   where id = p_wallet_id and user_id = p_user_id
   for update;
  if not found then raise exception 'WALLET_NOT_FOUND'; end if;

  v_name := case when p_changes ? 'name' then nullif(btrim(p_changes->>'name'), '') else v_wallet.name end;
  v_description := case when p_changes ? 'description' then p_changes->>'description' else v_wallet.description end;
  v_category := case when p_changes ? 'category' then p_changes->>'category' else v_wallet.category end;
  if p_changes ? 'targetKobo' then
    if p_changes->'targetKobo' = 'null'::jsonb then
      v_target_kobo := null;
    elsif (p_changes->>'targetKobo') ~ '^[0-9]+$' then
      v_target_kobo := (p_changes->>'targetKobo')::bigint;
    else
      raise exception 'Wallet target must be integer kobo.';
    end if;
  else
    v_target_kobo := v_wallet.target_kobo;
  end if;
  if v_name is null or length(v_name) > 60 then raise exception 'Wallet name is invalid.'; end if;
  if v_category not in ('Savings','Emergency','Rent','Bills','Education','Travel','Investment','Other') then
    raise exception 'Wallet category is invalid.';
  end if;
  if v_description is not null and length(v_description) > 240 then raise exception 'Wallet description is invalid.'; end if;
  if v_target_kobo is not null and v_target_kobo <= 0 then raise exception 'Wallet target must be positive integer kobo.'; end if;

  if p_status = 'archived' then
    v_balance := public.get_ledger_account_balance(p_user_id, 'wallet:' || p_wallet_id::text, 'NGN');
    if v_balance <> 0 then raise exception 'WALLET_HAS_FUNDS'; end if;
  end if;

  update public.wallets
     set name = v_name,
         category = v_category,
         description = v_description,
         target_kobo = v_target_kobo,
         status = p_status,
         archived_at = case when p_status = 'archived' then coalesce(archived_at, now()) else null end,
         updated_at = now()
   where id = p_wallet_id and user_id = p_user_id;
  if p_status = 'archived' then
    update public.split_rules
       set status = 'paused', updated_at = now()
     where user_id = p_user_id
       and destination_type = 'wallet'
       and destination_id = p_wallet_id
       and status = 'active';
  end if;

  return jsonb_build_object('id', p_wallet_id, 'status', p_status);
end;
$$;

create or replace function public.archive_beneficiary(p_user_id uuid, p_beneficiary_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null or p_beneficiary_id is null then
    raise exception 'Invalid beneficiary archive request.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_beneficiary_id::text, 4));
  perform 1 from public.beneficiaries
   where id = p_beneficiary_id and user_id = p_user_id and archived_at is null
   for update;
  if not found then raise exception 'BENEFICIARY_NOT_FOUND'; end if;
  if exists (
    select 1 from public.split_execution_items i
    join public.split_executions e on e.id = i.execution_id
    where e.user_id = p_user_id
      and i.destination_type = 'beneficiary'
      and i.destination_id = p_beneficiary_id
      and i.status = 'pending'
  ) then
    raise exception 'BENEFICIARY_HAS_PENDING_TRANSFERS';
  end if;
  update public.beneficiaries
     set archived_at = now(), updated_at = now()
   where id = p_beneficiary_id and user_id = p_user_id;
  update public.split_rules
     set status = 'paused', updated_at = now()
   where user_id = p_user_id
     and destination_type = 'beneficiary'
     and destination_id = p_beneficiary_id
     and status = 'active';
end;
$$;

revoke all on function public.post_wallet_to_salary(uuid,uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.post_wallet_to_salary(uuid,uuid,text,bigint) to service_role;
revoke all on function public.set_wallet_state(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.set_wallet_state(uuid,uuid,text,jsonb) to service_role;
revoke all on function public.archive_beneficiary(uuid,uuid) from public, anon, authenticated;
grant execute on function public.archive_beneficiary(uuid,uuid) to service_role;

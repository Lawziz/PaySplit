revoke update on public.profiles from authenticated;
grant update (first_name, last_name, country, phone, expected_salary_day, updated_at)
  on public.profiles to authenticated;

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
  if p_execution_type not in ('automatic','manual','scheduled','admin_test')
     or p_original_salary_kobo < 0 or p_available_kobo < 0 then
    raise exception 'Invalid split execution input.';
  end if;
  if (p_execution_type in ('automatic','admin_test') and p_salary_payment_id is null)
     or (p_execution_type in ('manual','scheduled') and p_salary_payment_id is not null) then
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

create or replace function public.get_admin_platform_metrics()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service-role access is required.';
  end if;

  return jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'verified_users', (select count(*) from public.profiles where kyc_status = 'approved'),
    'unverified_users', (select count(*) from public.profiles where kyc_status <> 'approved'),
    'salary_payin_count', (
      select count(*) from public.salary_payments where status = 'successful'
    ),
    'salary_payins_kobo', coalesce((
      select sum(amount_kobo) from public.salary_payments where status = 'successful'
    ), 0)::text,
    'split_executions', (select count(*) from public.split_executions),
    'failed_outbound_transfers', (
      select count(*) from public.split_execution_items
       where destination_type = 'beneficiary' and status = 'failed'
    ),
    'pending_outbound_transfers', (
      select count(*) from public.split_execution_items
       where destination_type = 'beneficiary' and status = 'pending'
    )
  );
end;
$$;
revoke all on function public.get_admin_platform_metrics() from public, anon, authenticated;
grant execute on function public.get_admin_platform_metrics() to service_role;

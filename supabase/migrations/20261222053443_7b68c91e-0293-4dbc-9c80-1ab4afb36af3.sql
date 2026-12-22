-- =====================================================================
-- Tholen Contractor Hub — authorization refinements
--  * Authorization helpers move to a schema the Data API does not expose.
--  * Office managers may manage non-owner memberships.
--  * Field employees may read the customer of jobs assigned to them.
-- Non-destructive: no table, column, row or function is dropped.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Private schema for SECURITY DEFINER helpers (not reachable through /rest/v1/rpc)
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Policies and triggers reference these by identity, so they keep working after the move.
alter function public.current_business_role(uuid) set schema private;
alter function public.is_business_member(uuid) set schema private;
alter function public.is_business_manager(uuid) set schema private;
alter function public.is_business_owner(uuid) set schema private;
alter function public.is_assigned_to_job(uuid) set schema private;
alter function public.can_view_profile(uuid) set schema private;
alter function public.register_business(text) set schema private;

-- True when the caller is an active member assigned to at least one job of this customer.
create function private.is_assigned_to_customer(_customer_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.jobs j
    join public.job_assignments a
      on a.business_id = j.business_id and a.job_id = j.id
    join public.memberships m
      on m.business_id = a.business_id and m.user_id = a.user_id
    where j.customer_id = _customer_id
      and a.user_id = (select auth.uid())
      and m.status = 'active'
  )
$$;

revoke all on function private.is_assigned_to_customer(uuid) from public, anon, authenticated;
grant execute on function private.is_assigned_to_customer(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Functions whose bodies named the moved helpers
-- ---------------------------------------------------------------------
create or replace function public.prepare_new_job()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _number integer;
begin
  if _uid is not null then
    if not private.is_business_manager(new.business_id) then
      raise exception 'Not allowed to create jobs for this business' using errcode = '42501';
    end if;
    new.created_by := _uid;
  end if;

  update public.businesses
  set next_job_number = next_job_number + 1
  where id = new.business_id
  returning next_job_number - 1 into _number;

  if not found then
    raise exception 'Business % does not exist', new.business_id using errcode = '23503';
  end if;

  new.job_number := _number;
  new.completed_at := case when new.status = 'completed' then now() else null end;
  return new;
end
$$;

create or replace function public.enforce_job_update_rules()
returns trigger language plpgsql set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _role public.membership_role;
  _ignored text[] := array['status', 'updated_at', 'completed_at'];
begin
  if new.business_id is distinct from old.business_id then
    raise exception 'A job cannot be moved to another business' using errcode = '42501';
  end if;
  if new.job_number is distinct from old.job_number then
    raise exception 'A job number cannot be changed' using errcode = '42501';
  end if;
  if new.created_by is distinct from old.created_by and new.created_by is not null then
    raise exception 'The creator of a job cannot be changed' using errcode = '42501';
  end if;

  if _uid is not null then
    _role := private.current_business_role(old.business_id);
    if _role is null then
      raise exception 'Not allowed to update this job' using errcode = '42501';
    end if;
    if _role = 'field_employee' then
      if (to_jsonb(new) - _ignored) is distinct from (to_jsonb(old) - _ignored) then
        raise exception 'Field employees can only update the status of a job' using errcode = '42501';
      end if;
      if new.status is distinct from old.status
         and (old.status not in ('scheduled', 'in_progress', 'on_hold')
              or new.status not in ('in_progress', 'on_hold', 'completed')) then
        raise exception 'Field employees cannot change a job from % to %', old.status, new.status
          using errcode = '42501';
      end if;
    end if;
  end if;

  if new.status = 'completed' and old.status <> 'completed' then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  else
    new.completed_at := old.completed_at;
  end if;

  return new;
end
$$;

-- Public entry point for onboarding. Runs with the caller's own rights; the
-- privileged work stays in private.register_business, which checks auth.uid().
create function public.register_business(_name text)
returns uuid
language sql security invoker set search_path = ''
as $$
  select private.register_business(_name)
$$;

revoke all on function public.register_business(text) from public, anon, authenticated;
grant execute on function public.register_business(text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Memberships: office managers manage non-owner memberships
-- ---------------------------------------------------------------------
alter policy "Memberships: owners add" on public.memberships
  rename to "Memberships: owners add any, office managers add non-owners";
alter policy "Memberships: owners add any, office managers add non-owners" on public.memberships
  with check (
    private.is_business_owner(business_id)
    or (role <> 'owner' and private.is_business_manager(business_id))
  );

alter policy "Memberships: owners update" on public.memberships
  rename to "Memberships: owners update any, office managers update non-owners";
alter policy "Memberships: owners update any, office managers update non-owners" on public.memberships
  using (
    private.is_business_owner(business_id)
    or (role <> 'owner' and private.is_business_manager(business_id))
  )
  with check (
    private.is_business_owner(business_id)
    or (role <> 'owner' and private.is_business_manager(business_id))
  );

alter policy "Memberships: owners remove" on public.memberships
  rename to "Memberships: owners remove any, office managers remove non-owners";
alter policy "Memberships: owners remove any, office managers remove non-owners" on public.memberships
  using (
    private.is_business_owner(business_id)
    or (role <> 'owner' and private.is_business_manager(business_id))
  );

-- ---------------------------------------------------------------------
-- 4. Customers: field employees read the customer of their assigned jobs
-- ---------------------------------------------------------------------
alter policy "Customers: managers view" on public.customers
  rename to "Customers: managers view all, field employees view assigned";
alter policy "Customers: managers view all, field employees view assigned" on public.customers
  using (
    private.is_business_manager(business_id)
    or private.is_assigned_to_customer(id)
  );
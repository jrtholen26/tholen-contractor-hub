-- =====================================================================
-- Tholen Contractor Hub — database foundation
-- Tables, integrity rules, row level security and business onboarding.
-- Non-destructive: creates new objects only.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Enumerations
-- ---------------------------------------------------------------------
create type public.membership_role as enum ('owner', 'office_manager', 'field_employee');
create type public.membership_status as enum ('active', 'invited', 'inactive');
create type public.job_status as enum ('new', 'quoted', 'scheduled', 'in_progress', 'on_hold', 'completed', 'cancelled');
create type public.job_priority as enum ('low', 'normal', 'high', 'urgent');
create type public.customer_type as enum ('residential', 'commercial');

-- ---------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text check (full_name is null or char_length(full_name) <= 200),
  phone text check (phone is null or char_length(phone) <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  phone text,
  email text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  -- Next job number to hand out; only prepare_new_job() advances it, under a row lock.
  next_job_number integer not null default 1 check (next_job_number >= 1),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.membership_role not null default 'field_employee',
  status public.membership_status not null default 'invited',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint memberships_business_user_key unique (business_id, user_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_type public.customer_type not null default 'residential',
  name text not null check (char_length(btrim(name)) between 1 and 200),
  contact_name text,
  email text,
  phone text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_business_id_id_key unique (business_id, id)
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null,
  job_number integer not null check (job_number >= 1),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text,
  status public.job_status not null default 'new',
  priority public.job_priority not null default 'normal',
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  completed_at timestamptz,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint jobs_business_id_id_key unique (business_id, id),
  constraint jobs_business_job_number_key unique (business_id, job_number),
  constraint jobs_schedule_order check (scheduled_end is null or scheduled_start is null or scheduled_end >= scheduled_start),
  -- The customer must belong to the same business. NO ACTION: a customer with jobs cannot be deleted.
  constraint jobs_customer_same_business_fkey
    foreign key (business_id, customer_id) references public.customers (business_id, id)
);

create table public.job_assignments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_id uuid not null,
  user_id uuid not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint job_assignments_job_user_key unique (job_id, user_id),
  constraint job_assignments_job_same_business_fkey
    foreign key (business_id, job_id) references public.jobs (business_id, id) on delete cascade,
  -- The assignee must hold a membership in the same business.
  constraint job_assignments_member_same_business_fkey
    foreign key (business_id, user_id) references public.memberships (business_id, user_id) on delete cascade
);

create table public.job_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_id uuid not null,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_notes_job_same_business_fkey
    foreign key (business_id, job_id) references public.jobs (business_id, id) on delete cascade
);

create table public.job_activity (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_id uuid not null,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null check (event_type in (
    'job_created', 'status_changed', 'job_updated', 'assignment_added', 'assignment_removed', 'note_added'
  )),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint job_activity_job_same_business_fkey
    foreign key (business_id, job_id) references public.jobs (business_id, id) on delete cascade
);

-- ---------------------------------------------------------------------
-- 3. Indexes (unique constraints above already cover their leading columns)
-- ---------------------------------------------------------------------
create index businesses_created_by_idx on public.businesses (created_by);
create index memberships_user_id_idx on public.memberships (user_id, status);
create index memberships_business_role_idx on public.memberships (business_id, role, status);
create index memberships_created_by_idx on public.memberships (created_by);
create index customers_business_name_idx on public.customers (business_id, name);
create index customers_created_by_idx on public.customers (created_by);
create index jobs_business_status_idx on public.jobs (business_id, status);
create index jobs_business_customer_idx on public.jobs (business_id, customer_id);
create index jobs_business_scheduled_start_idx on public.jobs (business_id, scheduled_start);
create index jobs_created_by_idx on public.jobs (created_by);
create index job_assignments_business_job_idx on public.job_assignments (business_id, job_id);
create index job_assignments_business_user_idx on public.job_assignments (business_id, user_id);
create index job_assignments_user_id_idx on public.job_assignments (user_id);
create index job_assignments_created_by_idx on public.job_assignments (created_by);
create index job_notes_business_job_created_idx on public.job_notes (business_id, job_id, created_at);
create index job_notes_author_id_idx on public.job_notes (author_id);
create index job_activity_business_job_created_idx on public.job_activity (business_id, job_id, created_at desc);
create index job_activity_actor_id_idx on public.job_activity (actor_id);

-- ---------------------------------------------------------------------
-- 4. Table privileges: start from nothing, grant the minimum.
--    Column-level UPDATE grants keep keys and system-managed columns read-only.
-- ---------------------------------------------------------------------
revoke all on public.profiles, public.businesses, public.memberships, public.customers,
  public.jobs, public.job_assignments, public.job_notes, public.job_activity
  from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

grant select on public.businesses to authenticated;
grant update (name, phone, email, address_line1, address_line2, city, state, postal_code)
  on public.businesses to authenticated;

grant select, insert, delete on public.memberships to authenticated;
grant update (role, status) on public.memberships to authenticated;

grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;
grant select, insert, delete on public.job_assignments to authenticated;

grant select, insert, delete on public.job_notes to authenticated;
grant update (body) on public.job_notes to authenticated;

grant select on public.job_activity to authenticated;

grant all on public.profiles, public.businesses, public.memberships, public.customers,
  public.jobs, public.job_assignments, public.job_notes, public.job_activity
  to service_role;

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.memberships enable row level security;
alter table public.customers enable row level security;
alter table public.jobs enable row level security;
alter table public.job_assignments enable row level security;
alter table public.job_notes enable row level security;
alter table public.job_activity enable row level security;

-- ---------------------------------------------------------------------
-- 5. Authorization functions
--    SECURITY DEFINER so policies can consult memberships without recursing
--    into the memberships policies. None takes a user id: each answers only
--    for the caller (auth.uid()), so it cannot be used to probe other users.
-- ---------------------------------------------------------------------
create function public.current_business_role(_business_id uuid)
returns public.membership_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.memberships m
  where m.business_id = _business_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
$$;

create function public.is_business_member(_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = _business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
$$;

create function public.is_business_manager(_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = _business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner', 'office_manager')
  )
$$;

create function public.is_business_owner(_business_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = _business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = 'owner'
  )
$$;

create function public.is_assigned_to_job(_job_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.job_assignments a
    join public.memberships m
      on m.business_id = a.business_id and m.user_id = a.user_id
    where a.job_id = _job_id
      and a.user_id = (select auth.uid())
      and m.status = 'active'
  )
$$;

-- A profile is visible to its owner and to active owners/office managers
-- of a business the profile's user belongs to.
create function public.can_view_profile(_profile_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select _profile_id = (select auth.uid())
    or exists (
      select 1
      from public.memberships me
      join public.memberships them on them.business_id = me.business_id
      where me.user_id = (select auth.uid())
        and me.status = 'active'
        and me.role in ('owner', 'office_manager')
        and them.user_id = _profile_id
    )
$$;

-- ---------------------------------------------------------------------
-- 6. Business onboarding
-- ---------------------------------------------------------------------
create function public.register_business(_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _clean text := btrim(coalesce(_name, ''));
  _business_id uuid;
begin
  if _uid is null then
    raise exception 'You must be signed in to register a business' using errcode = '42501';
  end if;
  if char_length(_clean) not between 1 and 120 then
    raise exception 'Business name must be between 1 and 120 characters' using errcode = '22023';
  end if;

  -- Normally created at sign-up; ensured here so onboarding never depends on it.
  insert into public.profiles (id, email)
  select u.id, u.email from auth.users u where u.id = _uid
  on conflict (id) do nothing;

  insert into public.businesses (name, created_by)
  values (_clean, _uid)
  returning id into _business_id;

  -- The caller can only ever become owner of the business created in this call.
  insert into public.memberships (business_id, user_id, role, status, created_by)
  values (_business_id, _uid, 'owner', 'active', _uid);

  return _business_id;
end
$$;

-- ---------------------------------------------------------------------
-- 7. Trigger functions
-- ---------------------------------------------------------------------
create function public.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create function public.set_created_by()
returns trigger language plpgsql set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is not null then
    new.created_by := _uid;
  end if;
  return new;
end
$$;

create function public.prevent_business_id_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.business_id is distinct from old.business_id then
    raise exception 'A record cannot be moved to another business' using errcode = '42501';
  end if;
  return new;
end
$$;

-- Profile creation at sign-up, and email kept in step with the account.
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 200), ''))
  on conflict (id) do nothing;
  return new;
end
$$;

create function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end
$$;

-- A business always keeps at least one active owner; membership keys are fixed.
create function public.protect_membership()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'A membership cannot be reassigned to another user' using errcode = '42501';
  end if;

  if old.role = 'owner' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active') then
    -- Serialise concurrent owner changes for this business. If the business row is
    -- gone, this delete is part of removing the whole business and is allowed.
    perform 1 from public.businesses b where b.id = old.business_id for update;
    if found and not exists (
      select 1 from public.memberships m
      where m.business_id = old.business_id
        and m.id <> old.id
        and m.role = 'owner'
        and m.status = 'active'
    ) then
      raise exception 'A business must keep at least one active owner' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

-- New jobs: authorise, stamp the creator, and take the next job number while
-- holding the business row lock, so concurrent inserts can never share a number.
create function public.prepare_new_job()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _number integer;
begin
  if _uid is not null then
    if not public.is_business_manager(new.business_id) then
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

-- Job updates: fixed keys, role-based limits, system-managed completion time.
create function public.enforce_job_update_rules()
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
    _role := public.current_business_role(old.business_id);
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

-- Activity history, written only by these triggers.
create function public.log_job_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  _ignored text[] := array['updated_at', 'created_by'];
begin
  if tg_op = 'INSERT' then
    insert into public.job_activity (business_id, job_id, actor_id, event_type, details)
    values (new.business_id, new.id, auth.uid(), 'job_created',
            jsonb_build_object('job_number', new.job_number, 'status', new.status));
  elsif new.status is distinct from old.status then
    insert into public.job_activity (business_id, job_id, actor_id, event_type, details)
    values (new.business_id, new.id, auth.uid(), 'status_changed',
            jsonb_build_object('from', old.status, 'to', new.status));
  elsif (to_jsonb(new) - _ignored) is distinct from (to_jsonb(old) - _ignored) then
    insert into public.job_activity (business_id, job_id, actor_id, event_type)
    values (new.business_id, new.id, auth.uid(), 'job_updated');
  end if;
  return null;
end
$$;

create function public.log_assignment_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.job_activity (business_id, job_id, actor_id, event_type, details)
    values (new.business_id, new.job_id, auth.uid(), 'assignment_added',
            jsonb_build_object('user_id', new.user_id));
  elsif exists (select 1 from public.jobs j where j.id = old.job_id) then
    -- Skipped when the job itself is being deleted.
    insert into public.job_activity (business_id, job_id, actor_id, event_type, details)
    values (old.business_id, old.job_id, auth.uid(), 'assignment_removed',
            jsonb_build_object('user_id', old.user_id));
  end if;
  return null;
end
$$;

create function public.log_note_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.job_activity (business_id, job_id, actor_id, event_type, details)
  values (new.business_id, new.job_id, auth.uid(), 'note_added',
          jsonb_build_object('note_id', new.id));
  return null;
end
$$;

-- ---------------------------------------------------------------------
-- 8. Function privileges: nothing for anon; signed-in users may call only
--    the authorization helpers and register_business.
-- ---------------------------------------------------------------------
revoke all on function
  public.current_business_role(uuid), public.is_business_member(uuid),
  public.is_business_manager(uuid), public.is_business_owner(uuid),
  public.is_assigned_to_job(uuid), public.can_view_profile(uuid),
  public.register_business(text),
  public.set_updated_at(), public.set_created_by(), public.prevent_business_id_change(),
  public.handle_new_user(), public.handle_user_email_change(), public.protect_membership(),
  public.prepare_new_job(), public.enforce_job_update_rules(),
  public.log_job_activity(), public.log_assignment_activity(), public.log_note_activity()
  from public, anon, authenticated;

grant execute on function
  public.current_business_role(uuid), public.is_business_member(uuid),
  public.is_business_manager(uuid), public.is_business_owner(uuid),
  public.is_assigned_to_job(uuid), public.can_view_profile(uuid),
  public.register_business(text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 9. Triggers
-- ---------------------------------------------------------------------
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Handing out a job number is not an edit to the business.
create trigger businesses_set_updated_at before update on public.businesses
  for each row when (new.next_job_number = old.next_job_number)
  execute function public.set_updated_at();

create trigger memberships_set_created_by before insert on public.memberships
  for each row execute function public.set_created_by();
create trigger memberships_prevent_business_change before update on public.memberships
  for each row execute function public.prevent_business_id_change();
create trigger memberships_protect before update or delete on public.memberships
  for each row execute function public.protect_membership();
create trigger memberships_set_updated_at before update on public.memberships
  for each row execute function public.set_updated_at();

create trigger customers_set_created_by before insert on public.customers
  for each row execute function public.set_created_by();
create trigger customers_prevent_business_change before update on public.customers
  for each row execute function public.prevent_business_id_change();
create trigger customers_set_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

create trigger jobs_prepare_new before insert on public.jobs
  for each row execute function public.prepare_new_job();
create trigger jobs_enforce_update_rules before update on public.jobs
  for each row execute function public.enforce_job_update_rules();
create trigger jobs_set_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();
create trigger jobs_log_activity after insert or update on public.jobs
  for each row execute function public.log_job_activity();

create trigger job_assignments_set_created_by before insert on public.job_assignments
  for each row execute function public.set_created_by();
create trigger job_assignments_log_activity after insert or delete on public.job_assignments
  for each row execute function public.log_assignment_activity();

create trigger job_notes_prevent_business_change before update on public.job_notes
  for each row execute function public.prevent_business_id_change();
create trigger job_notes_set_updated_at before update on public.job_notes
  for each row execute function public.set_updated_at();
create trigger job_notes_log_activity after insert on public.job_notes
  for each row execute function public.log_note_activity();

-- ---------------------------------------------------------------------
-- 10. Row level security policies (signed-in users only; anon has none)
-- ---------------------------------------------------------------------

-- profiles
create policy "Profiles: view own, managers view team"
  on public.profiles for select to authenticated
  using (public.can_view_profile(id));
create policy "Profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- businesses (created only through register_business; never deleted by users)
create policy "Businesses: members view"
  on public.businesses for select to authenticated
  using (public.is_business_member(id));
create policy "Businesses: owners update"
  on public.businesses for update to authenticated
  using (public.is_business_owner(id))
  with check (public.is_business_owner(id));

-- memberships
create policy "Memberships: view own, managers view team"
  on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or public.is_business_manager(business_id));
create policy "Memberships: owners add"
  on public.memberships for insert to authenticated
  with check (public.is_business_owner(business_id));
create policy "Memberships: owners update"
  on public.memberships for update to authenticated
  using (public.is_business_owner(business_id))
  with check (public.is_business_owner(business_id));
create policy "Memberships: owners remove"
  on public.memberships for delete to authenticated
  using (public.is_business_owner(business_id));

-- customers
create policy "Customers: managers view"
  on public.customers for select to authenticated
  using (public.is_business_manager(business_id));
create policy "Customers: managers add"
  on public.customers for insert to authenticated
  with check (public.is_business_manager(business_id));
create policy "Customers: managers update"
  on public.customers for update to authenticated
  using (public.is_business_manager(business_id))
  with check (public.is_business_manager(business_id));
create policy "Customers: managers remove"
  on public.customers for delete to authenticated
  using (public.is_business_manager(business_id));

-- jobs
create policy "Jobs: managers view all, field employees view assigned"
  on public.jobs for select to authenticated
  using (public.is_business_manager(business_id) or public.is_assigned_to_job(id));
create policy "Jobs: managers add"
  on public.jobs for insert to authenticated
  with check (public.is_business_manager(business_id));
create policy "Jobs: managers update all, field employees update assigned"
  on public.jobs for update to authenticated
  using (public.is_business_manager(business_id) or public.is_assigned_to_job(id))
  with check (public.is_business_manager(business_id) or public.is_assigned_to_job(id));
create policy "Jobs: managers remove"
  on public.jobs for delete to authenticated
  using (public.is_business_manager(business_id));

-- job_assignments
create policy "Assignments: managers view all, members view own"
  on public.job_assignments for select to authenticated
  using (
    public.is_business_manager(business_id)
    or (user_id = (select auth.uid()) and public.is_business_member(business_id))
  );
create policy "Assignments: managers add"
  on public.job_assignments for insert to authenticated
  with check (public.is_business_manager(business_id));
create policy "Assignments: managers remove"
  on public.job_assignments for delete to authenticated
  using (public.is_business_manager(business_id));

-- job_notes
create policy "Notes: managers view all, field employees view assigned jobs"
  on public.job_notes for select to authenticated
  using (public.is_business_manager(business_id) or public.is_assigned_to_job(job_id));
create policy "Notes: add as yourself on jobs you can access"
  on public.job_notes for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (public.is_business_manager(business_id) or public.is_assigned_to_job(job_id))
  );
create policy "Notes: authors edit own"
  on public.job_notes for update to authenticated
  using (
    author_id = (select auth.uid())
    and (public.is_business_manager(business_id) or public.is_assigned_to_job(job_id))
  )
  with check (
    author_id = (select auth.uid())
    and (public.is_business_manager(business_id) or public.is_assigned_to_job(job_id))
  );
create policy "Notes: managers remove any, authors remove own"
  on public.job_notes for delete to authenticated
  using (
    public.is_business_manager(business_id)
    or (author_id = (select auth.uid()) and public.is_assigned_to_job(job_id))
  );

-- job_activity (read-only; rows are written by triggers)
create policy "Activity: managers view all, field employees view assigned jobs"
  on public.job_activity for select to authenticated
  using (public.is_business_manager(business_id) or public.is_assigned_to_job(job_id));
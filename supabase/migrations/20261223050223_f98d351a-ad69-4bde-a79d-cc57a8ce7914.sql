-- Job Costs, phase 1: expenses, their audit history, internal labor rates, labor entries,
-- and the access rules for the private "receipts" bucket. No existing table or policy changes.

create type public.expense_category as enum ('materials', 'other');
create type public.expense_status as enum ('submitted', 'approved', 'rejected');

-- ---------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------
create table public.job_expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_id uuid not null,
  category public.expense_category not null default 'materials',
  vendor text not null,
  purchase_date date not null,
  description text,
  amount_cents integer not null,
  status public.expense_status not null default 'submitted',
  submitted_by uuid not null,
  manager_submitted boolean not null default false,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  rejection_reason text,
  no_receipt_reason text,
  receipt_path text,
  original_approved jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_expenses_business_id_id_key unique (business_id, id),
  constraint job_expenses_job_same_business_fkey
    foreign key (business_id, job_id) references public.jobs (business_id, id),
  constraint job_expenses_submitter_same_business_fkey
    foreign key (business_id, submitted_by) references public.memberships (business_id, user_id),
  constraint job_expenses_vendor_check check (char_length(btrim(vendor)) between 1 and 200),
  constraint job_expenses_description_check check (description is null or char_length(description) <= 1000),
  constraint job_expenses_amount_check check (amount_cents between 1 and 100000000),
  constraint job_expenses_purchase_date_check check (purchase_date >= date '2000-01-01'),
  constraint job_expenses_review_check check (
    (status = 'submitted') = (reviewed_by is null) and (reviewed_by is null) = (reviewed_at is null)
  ),
  constraint job_expenses_rejection_reason_check check (
    (status = 'rejected') = (rejection_reason is not null)
    and (rejection_reason is null or char_length(btrim(rejection_reason)) between 1 and 1000)
  ),
  constraint job_expenses_no_receipt_reason_check check (
    no_receipt_reason is null
    or (status = 'approved' and char_length(btrim(no_receipt_reason)) between 1 and 1000)
  ),
  constraint job_expenses_original_approved_check check (status <> 'approved' or original_approved is not null),
  constraint job_expenses_employee_receipt_check check (manager_submitted or receipt_path is not null),
  constraint job_expenses_receipt_path_check check (
    receipt_path is null
    or receipt_path ~ ('^' || business_id::text || '/' || job_id::text || '/' || id::text
                       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$')
  )
);

create table public.job_expense_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  expense_id uuid not null,
  actor_id uuid not null references public.profiles (id),
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint job_expense_events_expense_same_business_fkey
    foreign key (business_id, expense_id) references public.job_expenses (business_id, id) on delete cascade,
  constraint job_expense_events_type_check check (
    event_type in ('submitted', 'auto_approved', 'approved', 'rejected', 'resubmitted', 'edited', 'corrected')
  )
);

create table public.labor_rates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null,
  hourly_cost_cents integer not null,
  effective_from date not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint labor_rates_member_same_business_fkey
    foreign key (business_id, user_id) references public.memberships (business_id, user_id) on delete cascade,
  constraint labor_rates_cost_check check (hourly_cost_cents between 1 and 100000),
  constraint labor_rates_effective_from_check check (effective_from >= date '2000-01-01')
);

create table public.job_labor_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_id uuid not null,
  user_id uuid not null,
  work_date date not null,
  hours numeric(4, 2) not null,
  hourly_cost_cents integer not null,
  cost_cents integer not null,
  notes text,
  entered_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_labor_entries_job_same_business_fkey
    foreign key (business_id, job_id) references public.jobs (business_id, id),
  constraint job_labor_entries_member_same_business_fkey
    foreign key (business_id, user_id) references public.memberships (business_id, user_id),
  constraint job_labor_entries_job_user_date_key unique (job_id, user_id, work_date),
  constraint job_labor_entries_hours_check check (hours > 0 and hours <= 24),
  constraint job_labor_entries_rate_check check (hourly_cost_cents between 1 and 100000),
  constraint job_labor_entries_cost_check check (cost_cents = round(hours * hourly_cost_cents)::integer),
  constraint job_labor_entries_work_date_check check (work_date >= date '2000-01-01'),
  constraint job_labor_entries_notes_check check (notes is null or char_length(notes) <= 500)
);

-- ---------------------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------------------
create index job_expenses_job_idx on public.job_expenses (business_id, job_id);
create index job_expenses_review_idx on public.job_expenses (business_id, status, created_at desc);
create index job_expenses_submitter_idx on public.job_expenses (business_id, submitted_by, created_at desc);
create index job_expenses_reviewed_by_idx on public.job_expenses (reviewed_by) where reviewed_by is not null;
create index job_expense_events_expense_idx on public.job_expense_events (business_id, expense_id, created_at);
create index job_expense_events_actor_idx on public.job_expense_events (actor_id);
create index labor_rates_lookup_idx on public.labor_rates (business_id, user_id, effective_from desc, created_at desc);
create index labor_rates_created_by_idx on public.labor_rates (created_by);
create index job_labor_entries_job_idx on public.job_labor_entries (business_id, job_id);
create index job_labor_entries_member_idx on public.job_labor_entries (business_id, user_id, work_date);
create index job_labor_entries_entered_by_idx on public.job_labor_entries (entered_by);

-- ---------------------------------------------------------------------------------------
-- Grants: nothing for signed-out visitors; signed-in people get only the columns they may send.
-- ---------------------------------------------------------------------------------------
revoke all on public.job_expenses, public.job_expense_events, public.labor_rates, public.job_labor_entries
  from public, anon, authenticated;

grant select on public.job_expenses to authenticated;
grant insert (id, business_id, job_id, category, vendor, purchase_date, description, amount_cents, receipt_path)
  on public.job_expenses to authenticated;
grant update (category, vendor, purchase_date, description, amount_cents, receipt_path, status, rejection_reason, no_receipt_reason)
  on public.job_expenses to authenticated;

grant select on public.job_expense_events to authenticated;

grant select on public.labor_rates to authenticated;
grant insert (business_id, user_id, hourly_cost_cents, effective_from) on public.labor_rates to authenticated;

grant select, delete on public.job_labor_entries to authenticated;
grant insert (business_id, job_id, user_id, work_date, hours, notes) on public.job_labor_entries to authenticated;
grant update (work_date, hours, notes) on public.job_labor_entries to authenticated;

grant all on public.job_expenses, public.job_expense_events, public.labor_rates, public.job_labor_entries to service_role;

alter table public.job_expenses enable row level security;
alter table public.job_expense_events enable row level security;
alter table public.labor_rates enable row level security;
alter table public.job_labor_entries enable row level security;

-- ---------------------------------------------------------------------------------------
-- Helpers (private schema, not reachable through the Data API)
-- ---------------------------------------------------------------------------------------
create function private.receipt_exists(_path text, _owner uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _path is not null and exists (
    select 1 from storage.objects o
    where o.bucket_id = 'receipts'
      and o.name = _path
      and (_owner is null or o.owner_id = _owner::text)
  )
$$;

create function private.expense_values(_e public.job_expenses)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'category', _e.category,
    'vendor', _e.vendor,
    'purchase_date', _e.purchase_date,
    'description', _e.description,
    'amount_cents', _e.amount_cents,
    'receipt_path', _e.receipt_path
  )
$$;

create function private.can_upload_receipt(_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _parts text[] := string_to_array(coalesce(_name, ''), '/');
  _uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  _file constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$';
  _business uuid;
  _job uuid;
  _role public.membership_role;
  _expense public.job_expenses;
begin
  if _uid is null or coalesce(array_length(_parts, 1), 0) <> 4
     or _parts[1] !~ _uuid or _parts[2] !~ _uuid or _parts[3] !~ _uuid or _parts[4] !~ _file then
    return false;
  end if;
  _business := _parts[1]::uuid;
  _job := _parts[2]::uuid;

  _role := private.current_business_role(_business);
  if _role is null
     or not exists (select 1 from public.jobs j where j.id = _job and j.business_id = _business) then
    return false;
  end if;
  if _role = 'field_employee' and not private.is_assigned_to_job(_job) then
    return false;
  end if;

  select * into _expense from public.job_expenses e where e.id = _parts[3]::uuid;
  if not found then
    return true; -- the photo is uploaded first, then the expense is submitted with its path
  end if;
  if _expense.business_id <> _business or _expense.job_id <> _job then
    return false;
  end if;
  if _role = 'field_employee' then
    return _expense.submitted_by = _uid and _expense.status in ('submitted', 'rejected');
  end if;
  return _expense.status in ('submitted', 'rejected') or _expense.receipt_path is null;
end
$$;

create function private.can_read_receipt(_name text, _owner_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _first text := split_part(coalesce(_name, ''), '/', 1);
  _business uuid;
begin
  if _uid is null or _first !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  _business := _first::uuid;
  return private.is_business_manager(_business)
      or (_owner_id = _uid::text and private.is_business_member(_business));
end
$$;

-- ---------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------
create function private.prepare_job_expense()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _role public.membership_role;
begin
  if _uid is null then
    raise exception 'Expenses can only be recorded by a signed-in member of the business' using errcode = '42501';
  end if;
  _role := private.current_business_role(new.business_id);
  if _role is null then
    raise exception 'Not allowed to record expenses for this business' using errcode = '42501';
  end if;

  new.submitted_by := _uid;
  new.created_at := now();
  new.updated_at := now();
  new.rejection_reason := null;
  new.no_receipt_reason := null;

  if new.purchase_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'The purchase date cannot be in the future' using errcode = 'TC107';
  end if;

  if _role = 'field_employee' then
    if not private.is_assigned_to_job(new.job_id) then
      raise exception 'Field employees can only submit expenses for jobs assigned to them' using errcode = '42501';
    end if;
    if new.receipt_path is null then
      raise exception 'A receipt photo is required' using errcode = 'TC101';
    end if;
    if not private.receipt_exists(new.receipt_path, _uid) then
      raise exception 'The receipt photo was not found for this expense' using errcode = 'TC102';
    end if;
    new.manager_submitted := false;
    new.status := 'submitted';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.original_approved := null;
  else
    if new.receipt_path is not null and not private.receipt_exists(new.receipt_path) then
      raise exception 'The receipt photo was not found for this expense' using errcode = 'TC102';
    end if;
    new.manager_submitted := true;
    new.status := 'approved';
    new.reviewed_by := _uid;
    new.reviewed_at := now();
    new.original_approved := private.expense_values(new)
      || jsonb_build_object('approved_by', _uid, 'approved_at', new.reviewed_at, 'no_receipt_reason', null);
  end if;
  return new;
end
$$;

create function private.enforce_job_expense_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _role public.membership_role;
begin
  if _uid is null then
    raise exception 'Expenses can only be changed by a signed-in member of the business' using errcode = '42501';
  end if;
  if new.id <> old.id or new.business_id <> old.business_id or new.job_id <> old.job_id
     or new.submitted_by <> old.submitted_by then
    raise exception 'The business, job and submitter of an expense cannot be changed' using errcode = 'TC108';
  end if;
  _role := private.current_business_role(old.business_id);
  if _role is null then
    raise exception 'Not allowed to change this expense' using errcode = '42501';
  end if;

  -- Never taken from the request.
  new.manager_submitted := old.manager_submitted;
  new.created_at := old.created_at;
  new.original_approved := old.original_approved;
  new.updated_at := now();

  if new.purchase_date is distinct from old.purchase_date
     and new.purchase_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'The purchase date cannot be in the future' using errcode = 'TC107';
  end if;
  if old.receipt_path is not null and new.receipt_path is null then
    raise exception 'A receipt cannot be removed from an expense' using errcode = 'TC108';
  end if;

  if _role = 'field_employee' then
    if old.submitted_by <> _uid or old.status = 'approved' or not private.is_assigned_to_job(old.job_id) then
      raise exception 'Field employees can only correct their own expenses that are not approved' using errcode = '42501';
    end if;
    if new.status not in (old.status, 'submitted') then
      raise exception 'Only an owner or office manager can approve or reject an expense' using errcode = '42501';
    end if;
    if new.receipt_path is null then
      raise exception 'A receipt photo is required' using errcode = 'TC101';
    end if;
    if not private.receipt_exists(new.receipt_path, _uid) then
      raise exception 'The receipt photo was not found for this expense' using errcode = 'TC102';
    end if;
    -- Any correction by the employee sends the expense back for review.
    new.status := 'submitted';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.rejection_reason := null;
    new.no_receipt_reason := null;
    return new;
  end if;

  -- Owners and office managers.
  if new.receipt_path is distinct from old.receipt_path then
    if old.status = 'approved' and old.receipt_path is not null then
      raise exception 'The receipt on an approved expense cannot be replaced' using errcode = 'TC108';
    end if;
    if not private.receipt_exists(new.receipt_path) then
      raise exception 'The receipt photo was not found for this expense' using errcode = 'TC102';
    end if;
  end if;

  if new.status = old.status then
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.rejection_reason := old.rejection_reason;
    new.no_receipt_reason := old.no_receipt_reason;
    return new;
  end if;

  if new.status = 'approved' then
    new.reviewed_by := _uid;
    new.reviewed_at := now();
    new.rejection_reason := null;
    if old.manager_submitted or private.receipt_exists(new.receipt_path) then
      new.no_receipt_reason := null;
    else
      new.no_receipt_reason := nullif(btrim(coalesce(new.no_receipt_reason, '')), '');
      if new.no_receipt_reason is null then
        raise exception 'An explanation is required to approve an employee expense without a receipt' using errcode = 'TC103';
      end if;
    end if;
    if old.original_approved is null then
      new.original_approved := private.expense_values(new)
        || jsonb_build_object('approved_by', _uid, 'approved_at', new.reviewed_at,
                              'no_receipt_reason', new.no_receipt_reason);
    end if;
  elsif new.status = 'rejected' then
    new.rejection_reason := nullif(btrim(coalesce(new.rejection_reason, '')), '');
    if new.rejection_reason is null then
      raise exception 'A reason is required to reject an expense' using errcode = 'TC104';
    end if;
    new.reviewed_by := _uid;
    new.reviewed_at := now();
    new.no_receipt_reason := null;
  else
    if old.status <> 'rejected' then
      raise exception 'An approved expense cannot go back to submitted' using errcode = 'TC106';
    end if;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.rejection_reason := null;
    new.no_receipt_reason := null;
  end if;
  return new;
end
$$;

create function private.log_job_expense_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _type text;
  _changes jsonb;
  _details jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.job_expense_events (business_id, expense_id, actor_id, event_type, details)
    values (new.business_id, new.id, auth.uid(),
            case when new.status = 'approved' then 'auto_approved' else 'submitted' end,
            jsonb_build_object('status', new.status, 'values', private.expense_values(new)));
    return null;
  end if;

  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
  into _changes
  from jsonb_each(private.expense_values(new)) n
  join jsonb_each(private.expense_values(old)) o using (key)
  where n.value is distinct from o.value;

  if new.status is distinct from old.status then
    _type := case new.status when 'approved' then 'approved' when 'rejected' then 'rejected' else 'resubmitted' end;
  elsif _changes <> '{}'::jsonb then
    _type := case when old.status = 'approved' then 'corrected' else 'edited' end;
  else
    return null;
  end if;

  _details := jsonb_build_object(
    'status', jsonb_build_object('from', old.status, 'to', new.status),
    'changes', _changes
  );
  if _type = 'rejected' then
    _details := _details || jsonb_build_object('reason', new.rejection_reason);
  elsif _type = 'approved' then
    _details := _details || jsonb_build_object(
      'values', private.expense_values(new),
      'approved_without_receipt', new.no_receipt_reason is not null,
      'no_receipt_reason', new.no_receipt_reason
    );
  elsif _type = 'resubmitted' then
    _details := _details || jsonb_build_object('previous_rejection_reason', old.rejection_reason);
  end if;

  insert into public.job_expense_events (business_id, expense_id, actor_id, event_type, details)
  values (new.business_id, new.id, auth.uid(), _type, _details);
  return null;
end
$$;

-- Expenses and their history are never updated in place (history) or deleted; the only
-- exception is the removal of a whole business, when the business row is already gone.
create function private.refuse_cost_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.businesses b where b.id = old.business_id) then
      return old;
    end if;
  end if;
  raise exception 'Records in % are permanent and cannot be changed or deleted', tg_table_name using errcode = '42501';
end
$$;

create function private.refuse_labor_rate_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Allowed only as part of removing the business or that person's membership.
    if not exists (select 1 from public.businesses b where b.id = old.business_id)
       or not exists (select 1 from public.memberships m
                      where m.business_id = old.business_id and m.user_id = old.user_id) then
      return old;
    end if;
  end if;
  raise exception 'Labor rates are kept as history: add a new rate instead of changing one' using errcode = '42501';
end
$$;

create function private.prepare_labor_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null or not private.is_business_manager(new.business_id) then
    raise exception 'Only owners and office managers can set labor rates' using errcode = '42501';
  end if;
  new.created_by := _uid;
  new.created_at := now();
  return new;
end
$$;

create function private.prepare_labor_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _rate integer;
  _lookup boolean := true;
begin
  if _uid is null or not private.is_business_manager(new.business_id) then
    raise exception 'Only owners and office managers can record labor' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.business_id <> old.business_id or new.job_id <> old.job_id
       or new.user_id <> old.user_id then
      raise exception 'The business, job and person of a labor entry cannot be changed' using errcode = 'TC108';
    end if;
    new.entered_by := old.entered_by;
    new.created_at := old.created_at;
    if new.work_date = old.work_date then
      -- The rate copied when the entry was made stays, whatever the current rate is.
      new.hourly_cost_cents := old.hourly_cost_cents;
      _lookup := false;
    end if;
  else
    new.entered_by := _uid;
    new.created_at := now();
  end if;

  if new.work_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'The work date cannot be in the future' using errcode = 'TC107';
  end if;

  if _lookup then
    select r.hourly_cost_cents into _rate
    from public.labor_rates r
    where r.business_id = new.business_id
      and r.user_id = new.user_id
      and r.effective_from <= new.work_date
    order by r.effective_from desc, r.created_at desc
    limit 1;
    if _rate is null then
      raise exception 'Set an internal hourly cost rate for this person before recording labor' using errcode = 'TC105';
    end if;
    new.hourly_cost_cents := _rate;
  end if;

  new.cost_cents := round(new.hours * new.hourly_cost_cents)::integer;
  new.updated_at := now();
  return new;
end
$$;

revoke all on function
  private.receipt_exists(text, uuid),
  private.expense_values(public.job_expenses),
  private.can_upload_receipt(text),
  private.can_read_receipt(text, text),
  private.prepare_job_expense(),
  private.enforce_job_expense_update(),
  private.log_job_expense_event(),
  private.refuse_cost_record_change(),
  private.refuse_labor_rate_change(),
  private.prepare_labor_rate(),
  private.prepare_labor_entry()
from public, anon, authenticated;
grant execute on function private.can_upload_receipt(text), private.can_read_receipt(text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------
create trigger job_expenses_prepare before insert on public.job_expenses
  for each row execute function private.prepare_job_expense();
create trigger job_expenses_enforce_update before update on public.job_expenses
  for each row execute function private.enforce_job_expense_update();
create trigger job_expenses_no_delete before delete on public.job_expenses
  for each row execute function private.refuse_cost_record_change();
create trigger job_expenses_no_truncate before truncate on public.job_expenses
  for each statement execute function private.refuse_cost_record_change();
create trigger job_expenses_log_event after insert or update on public.job_expenses
  for each row execute function private.log_job_expense_event();

create trigger job_expense_events_append_only before update or delete on public.job_expense_events
  for each row execute function private.refuse_cost_record_change();
create trigger job_expense_events_no_truncate before truncate on public.job_expense_events
  for each statement execute function private.refuse_cost_record_change();

create trigger labor_rates_prepare before insert on public.labor_rates
  for each row execute function private.prepare_labor_rate();
create trigger labor_rates_keep_history before update or delete on public.labor_rates
  for each row execute function private.refuse_labor_rate_change();
create trigger labor_rates_no_truncate before truncate on public.labor_rates
  for each statement execute function private.refuse_labor_rate_change();

create trigger job_labor_entries_prepare before insert or update on public.job_labor_entries
  for each row execute function private.prepare_labor_entry();

-- ---------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------
create policy "Expenses: managers view all, members view own" on public.job_expenses
  for select to authenticated
  using (
    private.is_business_manager(business_id)
    or (submitted_by = (select auth.uid()) and private.is_business_member(business_id))
  );

create policy "Expenses: managers add, field employees add on assigned jobs" on public.job_expenses
  for insert to authenticated
  with check (
    submitted_by = (select auth.uid())
    and (
      private.is_business_manager(business_id)
      or (private.is_business_member(business_id) and private.is_assigned_to_job(job_id))
    )
  );

create policy "Expenses: managers review and correct, field employees fix own unapproved" on public.job_expenses
  for update to authenticated
  using (
    private.is_business_manager(business_id)
    or (submitted_by = (select auth.uid()) and status in ('submitted', 'rejected')
        and private.is_business_member(business_id) and private.is_assigned_to_job(job_id))
  )
  with check (
    private.is_business_manager(business_id)
    or (submitted_by = (select auth.uid()) and status = 'submitted'
        and private.is_business_member(business_id) and private.is_assigned_to_job(job_id))
  );

create policy "Expense history: managers view" on public.job_expense_events
  for select to authenticated
  using (private.is_business_manager(business_id));

create policy "Labor rates: managers view" on public.labor_rates
  for select to authenticated
  using (private.is_business_manager(business_id));

create policy "Labor rates: managers add" on public.labor_rates
  for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_business_manager(business_id));

create policy "Labor entries: managers view" on public.job_labor_entries
  for select to authenticated
  using (private.is_business_manager(business_id));

create policy "Labor entries: managers add" on public.job_labor_entries
  for insert to authenticated
  with check (entered_by = (select auth.uid()) and private.is_business_manager(business_id));

create policy "Labor entries: managers update" on public.job_labor_entries
  for update to authenticated
  using (private.is_business_manager(business_id))
  with check (private.is_business_manager(business_id));

create policy "Labor entries: managers remove" on public.job_labor_entries
  for delete to authenticated
  using (private.is_business_manager(business_id));

-- ---------------------------------------------------------------------------------------
-- Receipt storage: private bucket "receipts", path business/job/expense/file.
-- No update or delete rule exists, so a stored receipt can never be overwritten or removed.
-- ---------------------------------------------------------------------------------------
create policy "Receipts: managers and assigned employees upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and private.can_upload_receipt(name));

create policy "Receipts: managers view all, uploaders view own" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and private.can_read_receipt(name, owner_id));
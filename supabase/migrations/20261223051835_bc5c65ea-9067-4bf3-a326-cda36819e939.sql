-- Job Costs refinement, step 2 of 2: voiding approved expenses, a mandatory explanation for
-- manager expenses without a receipt, permanent labor history, and unambiguous rate history.
-- No rule of an existing (pre job-costs) table changes.

-- ---------------------------------------------------------------------------------------
-- Expenses: Voided status and the no-receipt explanation
-- ---------------------------------------------------------------------------------------
alter table public.job_expenses
  add column void_reason text,
  add column voided_by uuid references public.profiles (id),
  add column voided_at timestamptz;

alter table public.job_expenses
  drop constraint job_expenses_no_receipt_reason_check,
  drop constraint job_expenses_original_approved_check;

alter table public.job_expenses
  add constraint job_expenses_no_receipt_reason_check check (
    no_receipt_reason is null
    or (status in ('approved', 'voided') and char_length(btrim(no_receipt_reason)) between 1 and 1000)
  ),
  add constraint job_expenses_original_approved_check check (
    status not in ('approved', 'voided') or original_approved is not null
  ),
  add constraint job_expenses_receipt_or_reason_check check (
    status not in ('approved', 'voided') or receipt_path is not null or no_receipt_reason is not null
  ),
  add constraint job_expenses_void_check check (
    (status = 'voided') = (void_reason is not null)
    and (void_reason is null) = (voided_by is null)
    and (void_reason is null) = (voided_at is null)
    and (void_reason is null or char_length(btrim(void_reason)) between 1 and 1000)
  );

create index job_expenses_voided_by_idx on public.job_expenses (voided_by) where voided_by is not null;
create unique index job_expenses_receipt_path_key on public.job_expenses (receipt_path) where receipt_path is not null;

alter table public.job_expense_events drop constraint job_expense_events_type_check;
alter table public.job_expense_events add constraint job_expense_events_type_check check (
  event_type in ('submitted', 'auto_approved', 'approved', 'rejected', 'resubmitted', 'edited', 'corrected', 'voided')
);

grant insert (no_receipt_reason) on public.job_expenses to authenticated;
grant update (void_reason) on public.job_expenses to authenticated;

create or replace function private.prepare_job_expense()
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
  new.void_reason := null;
  new.voided_by := null;
  new.voided_at := null;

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
    new.no_receipt_reason := null;
    new.original_approved := null;
  else
    if new.receipt_path is not null then
      if not private.receipt_exists(new.receipt_path) then
        raise exception 'The receipt photo was not found for this expense' using errcode = 'TC102';
      end if;
      new.no_receipt_reason := null;
    else
      new.no_receipt_reason := nullif(btrim(coalesce(new.no_receipt_reason, '')), '');
      if new.no_receipt_reason is null then
        raise exception 'An explanation is required to record an expense without a receipt' using errcode = 'TC103';
      end if;
    end if;
    new.manager_submitted := true;
    new.status := 'approved';
    new.reviewed_by := _uid;
    new.reviewed_at := now();
    new.original_approved := private.expense_values(new)
      || jsonb_build_object('approved_by', _uid, 'approved_at', new.reviewed_at,
                            'no_receipt_reason', new.no_receipt_reason);
  end if;
  return new;
end
$$;

create or replace function private.enforce_job_expense_update()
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
  if old.status = 'voided' then
    raise exception 'A voided expense is final and cannot be changed' using errcode = 'TC106';
  end if;

  -- Never taken from the request.
  new.manager_submitted := old.manager_submitted;
  new.created_at := old.created_at;
  new.original_approved := old.original_approved;
  new.voided_by := null;
  new.voided_at := null;
  new.updated_at := now();

  if new.purchase_date is distinct from old.purchase_date
     and new.purchase_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'The purchase date cannot be in the future' using errcode = 'TC107';
  end if;
  if old.receipt_path is not null and new.receipt_path is null then
    raise exception 'A receipt cannot be removed from an expense' using errcode = 'TC108';
  end if;

  if _role = 'field_employee' then
    if old.submitted_by <> _uid or old.status not in ('submitted', 'rejected')
       or not private.is_assigned_to_job(old.job_id) then
      raise exception 'Field employees can only correct their own expenses that are not approved' using errcode = '42501';
    end if;
    if new.status not in (old.status, 'submitted') then
      raise exception 'Only an owner or office manager can approve, reject or void an expense' using errcode = '42501';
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
    new.void_reason := null;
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
    new.void_reason := null;
    return new;
  end if;

  if new.status = 'voided' then
    if old.status <> 'approved' then
      raise exception 'Only an approved expense can be voided' using errcode = 'TC106';
    end if;
    if private.expense_values(new) is distinct from private.expense_values(old) then
      raise exception 'An expense cannot be corrected and voided in the same change' using errcode = 'TC108';
    end if;
    new.void_reason := nullif(btrim(coalesce(new.void_reason, '')), '');
    if new.void_reason is null then
      raise exception 'A reason is required to void an expense' using errcode = 'TC109';
    end if;
    new.voided_by := _uid;
    new.voided_at := now();
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.rejection_reason := old.rejection_reason;
    new.no_receipt_reason := old.no_receipt_reason;
    return new;
  end if;

  new.void_reason := null;
  if new.status = 'approved' then
    new.reviewed_by := _uid;
    new.reviewed_at := now();
    new.rejection_reason := null;
    if private.receipt_exists(new.receipt_path) then
      new.no_receipt_reason := null;
    else
      new.no_receipt_reason := nullif(btrim(coalesce(new.no_receipt_reason, '')), '');
      if new.no_receipt_reason is null then
        raise exception 'An explanation is required to approve an expense without a receipt' using errcode = 'TC103';
      end if;
    end if;
    if old.original_approved is null then
      new.original_approved := private.expense_values(new)
        || jsonb_build_object('approved_by', _uid, 'approved_at', new.reviewed_at,
                              'no_receipt_reason', new.no_receipt_reason);
    end if;
  elsif new.status = 'rejected' then
    if old.status <> 'submitted' then
      raise exception 'An approved expense cannot be rejected; void it instead' using errcode = 'TC106';
    end if;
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

create or replace function private.log_job_expense_event()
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
            jsonb_build_object(
              'status', new.status,
              'values', private.expense_values(new),
              'recorded_without_receipt', new.no_receipt_reason is not null,
              'no_receipt_reason', new.no_receipt_reason));
    return null;
  end if;

  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
  into _changes
  from jsonb_each(private.expense_values(new)) n
  join jsonb_each(private.expense_values(old)) o using (key)
  where n.value is distinct from o.value;

  if new.status is distinct from old.status then
    _type := case new.status
      when 'approved' then 'approved'
      when 'rejected' then 'rejected'
      when 'voided' then 'voided'
      else 'resubmitted'
    end;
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
  elsif _type = 'voided' then
    _details := _details || jsonb_build_object(
      'reason', new.void_reason,
      'values', private.expense_values(new),
      'original_approved', new.original_approved
    );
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

-- ---------------------------------------------------------------------------------------
-- Labor rates: every row carries who and when; a second rate for the same start date is a
-- numbered correction with a reason, so the rate for a work date is never ambiguous.
-- ---------------------------------------------------------------------------------------
alter table public.labor_rates
  add column revision integer not null default 1,
  add column correction_reason text;

alter table public.labor_rates
  add constraint labor_rates_revision_key unique (business_id, user_id, effective_from, revision),
  add constraint labor_rates_correction_check check (
    revision >= 1
    and (revision = 1) = (correction_reason is null)
    and (correction_reason is null or char_length(btrim(correction_reason)) between 1 and 1000)
  );
drop index public.labor_rates_lookup_idx;

grant insert (correction_reason) on public.labor_rates to authenticated;

create or replace function private.prepare_labor_rate()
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

  select coalesce(max(r.revision), 0) + 1 into new.revision
  from public.labor_rates r
  where r.business_id = new.business_id
    and r.user_id = new.user_id
    and r.effective_from = new.effective_from;

  if new.revision = 1 then
    new.correction_reason := null;
  else
    new.correction_reason := nullif(btrim(coalesce(new.correction_reason, '')), '');
    if new.correction_reason is null then
      raise exception 'A rate already exists from this date: give a reason to correct it' using errcode = 'TC111';
    end if;
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------
-- Labor entries: never deleted or silently overwritten. A correction or a removal needs a
-- reason and is written to a permanent history; a removed entry stays as a record.
-- ---------------------------------------------------------------------------------------
alter table public.job_labor_entries
  add column change_reason text,
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles (id),
  add column removal_reason text;

alter table public.job_labor_entries
  drop constraint job_labor_entries_job_user_date_key,
  add constraint job_labor_entries_business_id_id_key unique (business_id, id),
  -- change_reason only carries the reason into the history; it is never stored on the entry.
  add constraint job_labor_entries_change_reason_check check (change_reason is null),
  add constraint job_labor_entries_removed_check check (
    (removed_at is null) = (removed_by is null)
    and (removed_at is null) = (removal_reason is null)
    and (removal_reason is null or char_length(btrim(removal_reason)) between 1 and 1000)
  );

create unique index job_labor_entries_active_job_user_date_key
  on public.job_labor_entries (job_id, user_id, work_date) where removed_at is null;
create index job_labor_entries_removed_by_idx on public.job_labor_entries (removed_by) where removed_by is not null;

drop policy "Labor entries: managers remove" on public.job_labor_entries;
revoke delete on public.job_labor_entries from authenticated;
grant update (change_reason, removal_reason) on public.job_labor_entries to authenticated;

create table public.job_labor_entry_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  entry_id uuid not null,
  job_id uuid not null,
  user_id uuid not null,
  actor_id uuid not null references public.profiles (id),
  event_type text not null,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint job_labor_entry_events_entry_same_business_fkey
    foreign key (business_id, entry_id) references public.job_labor_entries (business_id, id) on delete cascade,
  constraint job_labor_entry_events_type_check check (event_type in ('created', 'corrected', 'removed')),
  constraint job_labor_entry_events_reason_check check (
    event_type = 'created' or (reason is not null and char_length(btrim(reason)) between 1 and 1000)
  )
);
create index job_labor_entry_events_entry_idx on public.job_labor_entry_events (business_id, entry_id, created_at);
create index job_labor_entry_events_job_idx on public.job_labor_entry_events (business_id, job_id);
create index job_labor_entry_events_actor_idx on public.job_labor_entry_events (actor_id);

revoke all on public.job_labor_entry_events from public, anon, authenticated;
grant select on public.job_labor_entry_events to authenticated;
grant all on public.job_labor_entry_events to service_role;
alter table public.job_labor_entry_events enable row level security;

create policy "Labor history: managers view" on public.job_labor_entry_events
  for select to authenticated
  using (private.is_business_manager(business_id));

create function private.labor_values(_e public.job_labor_entries)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', _e.user_id,
    'job_id', _e.job_id,
    'work_date', _e.work_date,
    'hours', _e.hours,
    'hourly_cost_cents', _e.hourly_cost_cents,
    'cost_cents', _e.cost_cents,
    'notes', _e.notes
  )
$$;

create or replace function private.prepare_labor_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _rate integer;
  _lookup boolean := true;
  _reason text;
  _changes jsonb;
begin
  if _uid is null or not private.is_business_manager(new.business_id) then
    raise exception 'Only owners and office managers can record labor' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.business_id <> old.business_id or new.job_id <> old.job_id
       or new.user_id <> old.user_id then
      raise exception 'The business, job and person of a labor entry cannot be changed' using errcode = 'TC108';
    end if;
    if old.removed_at is not null then
      raise exception 'A removed labor entry is final and cannot be changed' using errcode = 'TC106';
    end if;
    new.entered_by := old.entered_by;
    new.created_at := old.created_at;
    new.removed_at := null;
    new.removed_by := null;
    _reason := nullif(btrim(coalesce(new.change_reason, '')), '');
    new.change_reason := null;

    if new.removal_reason is not null then
      -- Removal: the entry stays as a record and stops counting.
      new.removal_reason := nullif(btrim(new.removal_reason), '');
      if new.removal_reason is null then
        raise exception 'A reason is required to remove a labor entry' using errcode = 'TC110';
      end if;
      if (new.work_date, new.hours, new.notes) is distinct from (old.work_date, old.hours, old.notes) then
        raise exception 'A labor entry cannot be corrected and removed in the same change' using errcode = 'TC108';
      end if;
      new.hourly_cost_cents := old.hourly_cost_cents;
      new.cost_cents := old.cost_cents;
      new.removed_at := now();
      new.removed_by := _uid;
      new.updated_at := now();
      insert into public.job_labor_entry_events (business_id, entry_id, job_id, user_id, actor_id, event_type, reason, details)
      values (old.business_id, old.id, old.job_id, old.user_id, _uid, 'removed', new.removal_reason,
              jsonb_build_object('values', private.labor_values(old)));
      return new;
    end if;

    if (new.work_date, new.hours, new.notes) is not distinct from (old.work_date, old.hours, old.notes) then
      new.hourly_cost_cents := old.hourly_cost_cents;
      new.cost_cents := old.cost_cents;
      new.updated_at := old.updated_at;
      return new;
    end if;
    if _reason is null then
      raise exception 'A reason is required to correct a labor entry' using errcode = 'TC110';
    end if;
    if new.work_date = old.work_date then
      -- The rate copied when the entry was made stays, whatever the current rate is.
      new.hourly_cost_cents := old.hourly_cost_cents;
      _lookup := false;
    end if;
  else
    new.entered_by := _uid;
    new.created_at := now();
    new.change_reason := null;
    new.removed_at := null;
    new.removed_by := null;
    new.removal_reason := null;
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
    order by r.effective_from desc, r.revision desc
    limit 1;
    if _rate is null then
      raise exception 'Set an internal hourly cost rate for this person before recording labor' using errcode = 'TC105';
    end if;
    new.hourly_cost_cents := _rate;
  end if;

  new.cost_cents := round(new.hours * new.hourly_cost_cents)::integer;
  new.updated_at := now();

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
    into _changes
    from jsonb_each(private.labor_values(new)) n
    join jsonb_each(private.labor_values(old)) o using (key)
    where n.value is distinct from o.value;
    insert into public.job_labor_entry_events (business_id, entry_id, job_id, user_id, actor_id, event_type, reason, details)
    values (old.business_id, old.id, old.job_id, old.user_id, _uid, 'corrected', _reason,
            jsonb_build_object('before', private.labor_values(old), 'after', private.labor_values(new), 'changes', _changes));
  end if;
  return new;
end
$$;

create function private.log_labor_entry_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.job_labor_entry_events (business_id, entry_id, job_id, user_id, actor_id, event_type, details)
  values (new.business_id, new.id, new.job_id, new.user_id, new.entered_by, 'created',
          jsonb_build_object('values', private.labor_values(new)));
  return null;
end
$$;

revoke all on function private.labor_values(public.job_labor_entries), private.log_labor_entry_created()
  from public, anon, authenticated;

create trigger job_labor_entries_log_created after insert on public.job_labor_entries
  for each row execute function private.log_labor_entry_created();
create trigger job_labor_entries_no_delete before delete on public.job_labor_entries
  for each row execute function private.refuse_cost_record_change();
create trigger job_labor_entries_no_truncate before truncate on public.job_labor_entries
  for each statement execute function private.refuse_cost_record_change();
create trigger job_labor_entry_events_append_only before update or delete on public.job_labor_entry_events
  for each row execute function private.refuse_cost_record_change();
create trigger job_labor_entry_events_no_truncate before truncate on public.job_labor_entry_events
  for each statement execute function private.refuse_cost_record_change();
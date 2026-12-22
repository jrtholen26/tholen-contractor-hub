-- Team invitations. A membership is created only when the invited person, signed in with the
-- invited (confirmed) email address, accepts.

create type public.invitation_status as enum ('pending', 'accepted', 'cancelled', 'expired');

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  email text not null,
  role public.membership_role not null default 'field_employee',
  status public.invitation_status not null default 'pending',
  token_hash text not null,
  expires_at timestamptz not null,
  invited_by uuid references public.profiles (id) on delete set null,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invitations_email_normalised
    check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  constraint invitations_token_hash_format check (token_hash ~ '^[0-9a-f]{64}$')
);

create unique index invitations_token_hash_key on public.invitations (token_hash);
create unique index invitations_one_pending_per_email
  on public.invitations (business_id, email) where status = 'pending';
create index invitations_business_created_idx on public.invitations (business_id, created_at desc);
create index invitations_invited_by_idx on public.invitations (invited_by);
create index invitations_accepted_by_idx on public.invitations (accepted_by);

-- Privileges: managers may read everything except the token hash; nobody writes directly.
revoke all on public.invitations from public, anon, authenticated;
grant select (id, business_id, email, role, status, expires_at, invited_by, accepted_by,
              accepted_at, cancelled_at, created_at, updated_at)
  on public.invitations to authenticated;
grant all on public.invitations to service_role;

alter table public.invitations enable row level security;

create policy "Invitations: managers view"
  on public.invitations for select to authenticated
  using (private.is_business_manager(business_id));

create trigger invitations_set_updated_at before update on public.invitations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------
-- Internal: what an invitation means for the signed-in person.
create function private.invitation_state(_inv public.invitations)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _email text;
  _member_status public.membership_status;
begin
  if _uid is null then
    return 'invalid';
  end if;
  select lower(u.email) into _email
  from auth.users u
  where u.id = _uid and u.email_confirmed_at is not null;
  if _email is null or _email <> _inv.email then
    return 'wrong_account';
  end if;
  if _inv.status = 'accepted' then
    return 'used';
  end if;
  if _inv.status = 'cancelled' then
    return 'cancelled';
  end if;
  if _inv.status = 'expired' or _inv.expires_at <= now() then
    return 'expired';
  end if;
  -- The inviter must still hold the authority to grant this role.
  if not exists (
    select 1 from public.memberships m
    where m.business_id = _inv.business_id
      and m.user_id = _inv.invited_by
      and m.status = 'active'
      and (m.role = 'owner' or (m.role = 'office_manager' and _inv.role <> 'owner'))
  ) then
    return 'withdrawn';
  end if;
  select m.status into _member_status
  from public.memberships m
  where m.business_id = _inv.business_id and m.user_id = _uid;
  if _member_status = 'active' then
    return 'already_member';
  end if;
  if _member_status is not null then
    return 'membership_off';
  end if;
  return 'valid';
end
$$;

create function private.create_invitation(
  _business_id uuid, _email text, _role public.membership_role, _token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _clean text := lower(btrim(coalesce(_email, '')));
  _id uuid;
begin
  if _uid is null or not private.is_business_manager(_business_id) then
    raise exception 'Only owners and office managers can invite people' using errcode = '42501';
  end if;
  if _role = 'owner' and not private.is_business_owner(_business_id) then
    raise exception 'Only an owner can invite another owner' using errcode = '42501';
  end if;
  if _role is null
     or _clean !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or char_length(_clean) > 254
     or coalesce(_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invitation' using errcode = '22023';
  end if;
  if exists (
    select 1
    from public.memberships m
    join public.profiles p on p.id = m.user_id
    where m.business_id = _business_id and lower(p.email) = _clean
  ) then
    raise exception 'This person is already on the team' using errcode = 'TC001';
  end if;

  update public.invitations i
  set status = 'expired'
  where i.business_id = _business_id and i.email = _clean
    and i.status = 'pending' and i.expires_at <= now();

  begin
    insert into public.invitations (business_id, email, role, token_hash, expires_at, invited_by)
    values (_business_id, _clean, _role, _token_hash, now() + interval '7 days', _uid)
    returning id into _id;
  exception when unique_violation then
    raise exception 'An invitation for this email is already open' using errcode = 'TC002';
  end;
  return _id;
end
$$;

create function private.renew_invitation(_invitation_id uuid, _token_hash text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _inv public.invitations;
  _expires timestamptz := now() + interval '7 days';
begin
  select i.* into _inv from public.invitations i where i.id = _invitation_id for update;
  if not found or _uid is null or not private.is_business_manager(_inv.business_id) then
    raise exception 'Invitation not found' using errcode = 'TC003';
  end if;
  if _inv.role = 'owner' and not private.is_business_owner(_inv.business_id) then
    raise exception 'Only an owner can manage an owner invitation' using errcode = '42501';
  end if;
  if _inv.status not in ('pending', 'expired') then
    raise exception 'This invitation is no longer open' using errcode = 'TC004';
  end if;
  if coalesce(_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invitation' using errcode = '22023';
  end if;
  begin
    update public.invitations i
    set status = 'pending', token_hash = _token_hash, expires_at = _expires, invited_by = _uid
    where i.id = _inv.id;
  exception when unique_violation then
    raise exception 'An invitation for this email is already open' using errcode = 'TC002';
  end;
  return _expires;
end
$$;

create function private.cancel_invitation(_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _inv public.invitations;
begin
  select i.* into _inv from public.invitations i where i.id = _invitation_id for update;
  if not found or _uid is null or not private.is_business_manager(_inv.business_id) then
    raise exception 'Invitation not found' using errcode = 'TC003';
  end if;
  if _inv.role = 'owner' and not private.is_business_owner(_inv.business_id) then
    raise exception 'Only an owner can manage an owner invitation' using errcode = '42501';
  end if;
  if _inv.status <> 'pending' then
    raise exception 'This invitation is no longer open' using errcode = 'TC004';
  end if;
  update public.invitations i
  set status = 'cancelled', cancelled_at = now()
  where i.id = _inv.id;
end
$$;

create function private.preview_invitation(_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _inv public.invitations;
  _state text;
  _business text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in' using errcode = '42501';
  end if;
  select i.* into _inv
  from public.invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(_token, ''), 'UTF8')), 'hex');
  if not found then
    return jsonb_build_object('state', 'invalid');
  end if;
  _state := private.invitation_state(_inv);
  if _state in ('invalid', 'wrong_account') then
    return jsonb_build_object('state', _state);
  end if;
  select b.name into _business from public.businesses b where b.id = _inv.business_id;
  return jsonb_build_object(
    'state', _state,
    'businessName', _business,
    'role', _inv.role,
    'email', _inv.email,
    'expiresAt', _inv.expires_at
  );
end
$$;

create function private.accept_invitation(_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := auth.uid();
  _inv public.invitations;
  _state text;
begin
  if _uid is null then
    raise exception 'You must be signed in' using errcode = '42501';
  end if;
  select i.* into _inv
  from public.invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(_token, ''), 'UTF8')), 'hex')
  for update;
  if not found then
    return jsonb_build_object('state', 'invalid');
  end if;
  _state := private.invitation_state(_inv);
  if _state not in ('valid', 'already_member') then
    return jsonb_build_object('state', _state);
  end if;

  if _state = 'valid' then
    insert into public.profiles (id, email)
    select u.id, u.email from auth.users u where u.id = _uid
    on conflict (id) do nothing;

    -- Only ever this business and this role: both come from the invitation row.
    insert into public.memberships (business_id, user_id, role, status, created_by)
    values (_inv.business_id, _uid, _inv.role, 'active', _inv.invited_by);
  end if;

  update public.invitations i
  set status = 'accepted', accepted_by = _uid, accepted_at = now()
  where i.id = _inv.id;

  return jsonb_build_object('state', 'accepted', 'businessId', _inv.business_id);
end
$$;

revoke all on function
  private.invitation_state(public.invitations),
  private.create_invitation(uuid, text, public.membership_role, text),
  private.renew_invitation(uuid, text),
  private.cancel_invitation(uuid),
  private.preview_invitation(text),
  private.accept_invitation(text)
from public, anon, authenticated;
grant execute on function
  private.create_invitation(uuid, text, public.membership_role, text),
  private.renew_invitation(uuid, text),
  private.cancel_invitation(uuid),
  private.preview_invitation(text),
  private.accept_invitation(text)
to authenticated, service_role;

-- Public entry points (SECURITY INVOKER): the checks live in the private functions.
create function public.create_invitation(
  _business_id uuid, _email text, _role public.membership_role, _token_hash text
) returns uuid language sql set search_path = '' as $$
  select private.create_invitation(_business_id, _email, _role, _token_hash)
$$;
create function public.renew_invitation(_invitation_id uuid, _token_hash text)
returns timestamptz language sql set search_path = '' as $$
  select private.renew_invitation(_invitation_id, _token_hash)
$$;
create function public.cancel_invitation(_invitation_id uuid)
returns void language sql set search_path = '' as $$
  select private.cancel_invitation(_invitation_id)
$$;
create function public.preview_invitation(_token text)
returns jsonb language sql stable set search_path = '' as $$
  select private.preview_invitation(_token)
$$;
create function public.accept_invitation(_token text)
returns jsonb language sql set search_path = '' as $$
  select private.accept_invitation(_token)
$$;

revoke all on function
  public.create_invitation(uuid, text, public.membership_role, text),
  public.renew_invitation(uuid, text),
  public.cancel_invitation(uuid),
  public.preview_invitation(text),
  public.accept_invitation(text)
from public, anon, authenticated;
grant execute on function
  public.create_invitation(uuid, text, public.membership_role, text),
  public.renew_invitation(uuid, text),
  public.cancel_invitation(uuid),
  public.preview_invitation(text),
  public.accept_invitation(text)
to authenticated, service_role;

-- People now join a business only by accepting an invitation (or by registering their own
-- business), never by a direct insert.
drop policy "Memberships: owners add any, office managers add non-owners" on public.memberships;
revoke insert on public.memberships from authenticated;
-- Personal details: first and last name beside the existing full_name (the display name).
alter table public.profiles
  add column first_name text,
  add column last_name text;

alter table public.profiles
  add constraint profiles_first_name_check check (first_name is null or char_length(first_name) <= 100),
  add constraint profiles_last_name_check check (last_name is null or char_length(last_name) <= 100);

grant select (first_name, last_name) on public.profiles to authenticated;
grant update (first_name, last_name) on public.profiles to authenticated;

-- Business profile: owners and office managers of that business may change it.
alter policy "Businesses: owners update" on public.businesses
  rename to "Businesses: owners and office managers update";

alter policy "Businesses: owners and office managers update" on public.businesses
  using (private.is_business_manager(id))
  with check (private.is_business_manager(id));
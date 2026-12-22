-- Tholen Contractor Hub — business type for onboarding (additive, non-destructive)
alter table public.businesses add column business_type text;

alter table public.businesses
  add constraint businesses_business_type_length
  check (business_type is null or char_length(business_type) between 1 and 80);

-- Same column-level update rule as the other business details; the existing
-- "owners update" policy still decides who may change it.
grant update (business_type) on public.businesses to authenticated;
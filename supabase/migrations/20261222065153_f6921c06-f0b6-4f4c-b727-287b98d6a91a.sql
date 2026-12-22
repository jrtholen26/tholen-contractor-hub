alter table public.customers
  add column is_active boolean not null default true;

comment on column public.customers.is_active is
  'False when the business has deactivated the customer; the record and its jobs are kept.';
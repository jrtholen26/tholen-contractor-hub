-- The database already fills these in from the signed-in person (its guards overwrite whatever
-- is sent). Declaring that as the column default lets the app omit them when it adds a record.
alter table public.job_expenses alter column submitted_by set default auth.uid();
alter table public.labor_rates alter column created_by set default auth.uid();
alter table public.job_labor_entries alter column entered_by set default auth.uid();
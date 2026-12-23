-- Job Costs refinement, step 1 of 2: a formal Voided status for previously approved expenses.
-- (A new status value must exist before the rules in step 2 can refer to it.)
alter type public.expense_status add value if not exists 'voided';
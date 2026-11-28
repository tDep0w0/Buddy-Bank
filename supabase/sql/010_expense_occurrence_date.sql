begin;

alter table public.expense add column occurred_on date;
alter table public.expense add constraint expense_occurrence_calendar_range
  check (occurred_on between date '0001-01-01' and date '9999-12-31');
comment on column public.expense.occurred_on is
  'User-confirmed purchase calendar date; NULL means unknown. Not inferred from created_at.';

commit;

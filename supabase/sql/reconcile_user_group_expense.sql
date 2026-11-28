-- Pre-migration remediation, NOT part of the numbered 001-007 migration chain.
-- Purpose: deterministically rebuild the derived `user_group.expense` column
-- from canonical top-level `expense_split` allocations.
--
-- STATUS: PREPARED ONLY. Do NOT run against live Supabase without human approval
-- and a backup/PITR checkpoint. No live data has been changed by this work.
--
-- Approved decision:
--   * Expense records, top-level allocations, balances and debt rows are preserved.
--   * `user_group.expense` is the only column this script writes.
--   * Historical paid debt (including the 70.00 row) is NOT applied to balances.
--   * No settlement events are invented.
--
-- Run order: after backup, before `002_expense_money_numeric.sql`.
-- It is transactional and idempotent: a second run reports 0 affected rows.
-- Any failed precondition or post-check aborts the single transaction, so no
-- partial write is possible. In the SQL editor, use `rollback` after an error.

begin;

-- Allow safe reruns in the same SQL session and keep the script idempotent.
drop table if exists pg_temp._recon_group_totals;
drop table if exists pg_temp._recon_targets;
drop table if exists pg_temp._recon_balance_before;
drop table if exists pg_temp._recon_debt_before;

-- ---------------------------------------------------------------------------
-- 1. Snapshot before state (used for reporting and post-checks).
-- ---------------------------------------------------------------------------
create temp table _recon_group_totals as
select g.id as group_id,
       coalesce((select sum(ug.expense) from public.user_group ug
                  where ug.group_id = g.id), 0) as before_member_expense,
       coalesce((select sum(e.amount) from public.expense e
                  where e.group_id = g.id), 0) as expense_total
from public."group" g;

create temp table _recon_targets as
select ug.group_id,
       ug.user_id,
       ug.expense as before_expense,
       round(coalesce(t.amount, 0)::numeric, 2) as target_expense
from public.user_group ug
left join (
  select e.group_id, s.user_id, sum(s.amount) as amount
  from public.expense e
  join public.expense_split s
    on s.expense_id = e.id and s.receipt_item_id is null
  group by e.group_id, s.user_id
) t on t.group_id = ug.group_id and t.user_id = ug.user_id;

create temp table _recon_balance_before as
select group_id, user_id, balance from public.user_group;

create temp table _recon_debt_before as
select group_id, lender_id, borrower_id, amount, is_paid from public.debt;

-- ---------------------------------------------------------------------------
-- 2. Preconditions. Fail before any write if canonical data cannot support a
--    deterministic rebuild. These checks do not weaken 002's preflight.
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  with problems as (
    select 'non_positive_expense' as check_name, count(*)::text as rows
      from public.expense where amount <= 0 having count(*) > 0
    union all
    select 'negative_expense_split', count(*)::text
      from public.expense_split where amount < 0 having count(*) > 0
    union all
    select 'non_positive_receipt_item', count(*)::text
      from public.receipt_item where price <= 0 having count(*) > 0
    union all
    select 'top_split_total_mismatch', count(*)::text
      from (
        select e.id
        from public.expense e
        left join (
          select expense_id, sum(amount) as amount
          from public.expense_split
          where receipt_item_id is null
          group by expense_id
        ) s on s.expense_id = e.id
        where coalesce(s.amount, 0) <> e.amount
      ) bad having count(*) > 0
    union all
    select 'split_user_not_group_member', count(*)::text
      from public.expense_split s
      join public.expense e on e.id = s.expense_id
      left join public.user_group ug
        on ug.group_id = e.group_id and ug.user_id = s.user_id
      where ug.user_id is null having count(*) > 0
    union all
    select 'item_total_mismatch', count(*)::text
      from public.expense e
      join (
        select expense_id, sum(price) as amount
        from public.receipt_item group by expense_id
      ) i on i.expense_id = e.id
      where i.amount <> e.amount having count(*) > 0
    union all
    select 'item_split_vs_top_split_mismatch', count(*)::text
      from (
        with item_expenses as (
          select distinct expense_id from public.receipt_item
        ),
        item_agg as (
          select i.expense_id, s.user_id, sum(s.amount) as amount
          from public.receipt_item i
          join public.expense_split s on s.receipt_item_id = i.id
          group by i.expense_id, s.user_id
        ),
        top_agg as (
          select s.expense_id, s.user_id, sum(s.amount) as amount
          from public.expense_split s
          join item_expenses e on e.expense_id = s.expense_id
          where s.receipt_item_id is null
          group by s.expense_id, s.user_id
        )
        select coalesce(item_agg.expense_id, top_agg.expense_id) as expense_id,
               coalesce(item_agg.user_id, top_agg.user_id) as user_id,
               coalesce(item_agg.amount, 0) as item_amount,
               coalesce(top_agg.amount, 0) as top_amount
        from item_agg
        full join top_agg
          on top_agg.expense_id = item_agg.expense_id
         and top_agg.user_id = item_agg.user_id
      ) compared
      where item_amount <> top_amount
      having count(*) > 0
    union all
    select 'group_balance_sum_nonzero', count(*)::text
      from (
        select group_id from public.user_group
        group by group_id having sum(balance) <> 0
      ) bad having count(*) > 0
  )
  select string_agg(check_name || '=' || rows, ', ' order by check_name)
    into v_bad
    from problems;

  if v_bad is not null then
    raise exception 'reconciliation preflight failed: %', v_bad;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Expected affected rows and before/after totals.
-- ---------------------------------------------------------------------------
do $$
declare
  v_rows integer;
  v_before numeric;
  v_after numeric;
begin
  select count(*),
         coalesce(sum(before_expense), 0),
         coalesce(sum(target_expense), 0)
    into v_rows, v_before, v_after
    from _recon_targets
   where before_expense is distinct from target_expense;

  raise notice
    'reconcile_user_group_expense: affected_rows=%, before_total=%, after_total=%',
    v_rows, v_before, v_after;
end $$;

-- ---------------------------------------------------------------------------
-- 4. The only write: recompute the derived column.
-- ---------------------------------------------------------------------------
update public.user_group ug
   set expense = t.target_expense
  from _recon_targets t
 where ug.group_id = t.group_id
   and ug.user_id = t.user_id
   and ug.expense is distinct from t.target_expense;

-- ---------------------------------------------------------------------------
-- 5. Post-checks: derived totals, row counts, balances and debt are intact.
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  with problems as (
    select 'member_expense_mismatch' as check_name, count(*)::text as rows
      from public.user_group ug
      join _recon_targets t
        on t.group_id = ug.group_id and t.user_id = ug.user_id
     where ug.expense is distinct from t.target_expense
     having count(*) > 0
    union all
    select 'group_total_mismatch', count(*)::text
      from (
        select g.group_id, g.expense_total,
               coalesce((select sum(ug.expense) from public.user_group ug
                          where ug.group_id = g.group_id), 0) as after_total
        from _recon_group_totals g
      ) bad
     where after_total <> expense_total
     having count(*) > 0
    union all
    select 'negative_member_expense', count(*)::text
      from public.user_group where expense < 0 having count(*) > 0
    union all
    select 'membership_row_count_changed', count(*)::text
      from (
        select count(*) as cnt from public.user_group
        union all
        select count(*) from _recon_targets
      ) counts
     group by cnt having min(cnt) <> max(cnt)
    union all
    select 'balance_changed', count(*)::text
      from public.user_group ug
      join _recon_balance_before b
        on b.group_id = ug.group_id and b.user_id = ug.user_id
     where ug.balance is distinct from b.balance
     having count(*) > 0
    union all
    select 'debt_row_changed', count(*)::text
      from public.debt d
     where not exists (
       select 1 from _recon_debt_before b
        where b.group_id = d.group_id
          and b.lender_id = d.lender_id
          and b.borrower_id = d.borrower_id
          and b.amount = d.amount
          and b.is_paid = d.is_paid
     )
     having count(*) > 0
  )
  select string_agg(check_name || '=' || rows, ', ' order by check_name)
    into v_bad
    from problems;

  if v_bad is not null then
    raise exception 'reconciliation post-check failed: %', v_bad;
  end if;
end $$;

commit;

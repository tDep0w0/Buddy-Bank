-- Version: 002
-- Purpose: convert monetary columns from double precision to NUMERIC(12,2).
-- STATUS: PREPARED ONLY. Do NOT apply from this repository and do NOT run it
-- against the real Supabase project until a human operator has reviewed live
-- data, taken a backup and scheduled a maintenance window.
--
-- Run the WHOLE FILE as one SQL statement in the maintenance window. The
-- explicit transaction, early ACCESS EXCLUSIVE table locks and preflight DO
-- block prevent a concurrent writer from changing data between validation and
-- conversion. If any check fails, the transaction aborts and no ALTER TABLE is
-- attempted. This migration never repairs, deletes or invents financial data.
--
-- Required operator sequence:
--   1. Take a database backup / verified point-in-time recovery checkpoint.
--   2. Announce a maintenance window; stop old float-writing app instances.
--   3. Apply 001_add_expense_created_by.sql first if it is not already applied.
--   4. Run 002_expense_money_numeric_reconciliation.sql and review every row.
--   5. Reconcile or quarantine inconsistent groups by human decision. This
--      migration does not do that automatically. Legacy top-level splits at
--      exactly zero are accepted only when every expense/item/group/debt
--      invariant still reconciles; negative splits and unnecessary new zero
--      allocations remain invalid.
--   6. Run this file. If it fails, fix the reported data or restore the backup;
--      never bypass a failed preflight.
--   7. Deploy the Decimal backend in the same release window.
--   8. Run the post-migration verification queries at the end of this file.
--
-- Rollback limitation: converting NUMERIC(12,2) back to double precision loses
-- the exact decimal contract and cannot reconstruct discarded sub-cent values.
-- Rollback requires restoring the pre-migration backup, not just a reverse ALTER.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '120s';

-- Serialize all financial writers before any validation reads.
lock table public.expense,
           public.receipt_item,
           public.expense_split,
           public.user_group,
           public.debt
  in access exclusive mode;

-- Read-only preflight report for human review (safe to run before the window):
--
--   -- Null / non-finite / out-of-range values (all six columns).
--   select 'expense.amount' as column_name, count(*) as bad_rows
--     from public.expense
--    where amount is null or not (abs(amount) <= 9999999999.99)
--   union all select 'receipt_item.price', count(*)
--     from public.receipt_item
--    where price is null or not (abs(price) <= 9999999999.99)
--   union all select 'expense_split.amount', count(*)
--     from public.expense_split
--    where amount is null or not (abs(amount) <= 9999999999.99)
--   union all select 'user_group.balance', count(*)
--     from public.user_group
--    where balance is null or not (abs(balance) <= 9999999999.99)
--   union all select 'user_group.expense', count(*)
--     from public.user_group
--    where expense is null or not (abs(expense) <= 9999999999.99)
--   union all select 'debt.amount', count(*)
--     from public.debt
--    where amount is null or not (abs(amount) <= 9999999999.99);
--
--   -- Rounded target overflow (ROUND_HALF_UP can push a sub-cent value over cap).
--   select 'expense.amount' as column_name, count(*) as overflow_rows
--     from public.expense
--    where amount is not null
--      and case when abs(amount) <= 9999999999.99
--               then abs(round(amount::numeric, 2)) > 9999999999.99
--               else false end
--   union all select 'receipt_item.price', count(*)
--     from public.receipt_item
--    where price is not null
--      and case when abs(price) <= 9999999999.99
--               then abs(round(price::numeric, 2)) > 9999999999.99
--               else false end
--   union all select 'expense_split.amount', count(*)
--     from public.expense_split
--    where amount is not null
--      and case when abs(amount) <= 9999999999.99
--               then abs(round(amount::numeric, 2)) > 9999999999.99
--               else false end
--   union all select 'user_group.balance', count(*)
--     from public.user_group
--    where balance is not null
--      and case when abs(balance) <= 9999999999.99
--               then abs(round(balance::numeric, 2)) > 9999999999.99
--               else false end
--   union all select 'user_group.expense', count(*)
--     from public.user_group
--    where expense is not null
--      and case when abs(expense) <= 9999999999.99
--               then abs(round(expense::numeric, 2)) > 9999999999.99
--               else false end
--   union all select 'debt.amount', count(*)
--     from public.debt
--    where amount is not null
--      and case when abs(amount) <= 9999999999.99
--               then abs(round(amount::numeric, 2)) > 9999999999.99
--               else false end;
--
--   -- Individual rounding deltas (one example; see the reconciliation script
--   -- for every column and entity).
--   select id, amount as original, round(amount::numeric, 2) as converted,
--          round(amount::numeric, 2) - amount::numeric as delta
--     from public.expense
--    where amount is not null
--      and abs(amount) <= 9999999999.99
--      and round(amount::numeric, 2) <> amount::numeric;
--
--   -- Expense totals vs canonical top-level splits.
--   with expense as (
--     select id, round(amount::numeric, 2) as amount from public.expense
--      where amount is not null and abs(amount) <= 9999999999.99
--   ), split_total as (
--     select expense_id, sum(round(amount::numeric, 2)) as amount, count(*) as row_count
--       from public.expense_split
--      where receipt_item_id is null
--        and amount is not null and abs(amount) <= 9999999999.99
--      group by expense_id
--   )
--   select e.id, e.amount as expense_amount, s.amount as split_amount, s.row_count
--     from expense e left join split_total s on s.expense_id = e.id
--    where coalesce(s.row_count, 0) = 0
--       or s.amount is distinct from e.amount;
--
-- Additional grouped checks (item splits, item totals, canonical allocations,
-- group balances and outstanding debts) are implemented in the separate
-- reconciliation script and enforced by the DO block below.

drop view if exists pg_temp.m002_expense;
drop view if exists pg_temp.m002_receipt_item;
drop view if exists pg_temp.m002_expense_split;
drop view if exists pg_temp.m002_user_group;
drop view if exists pg_temp.m002_debt;

-- Converted values are materialized once. Rows with invalid raw values become
-- NULL here and are rejected by the preflight checks before any conversion.
create temp view pg_temp.m002_expense as
select id,
       group_id,
       case when amount is not null and abs(amount) <= 9999999999.99
            then round(amount::numeric, 2) end as amount
  from public.expense;

create temp view pg_temp.m002_receipt_item as
select id,
       expense_id,
       case when price is not null and abs(price) <= 9999999999.99
            then round(price::numeric, 2) end as price
  from public.receipt_item;

create temp view pg_temp.m002_expense_split as
select id,
       expense_id,
       receipt_item_id,
       user_id,
       case when amount is not null and abs(amount) <= 9999999999.99
            then round(amount::numeric, 2) end as amount
  from public.expense_split;

create temp view pg_temp.m002_user_group as
select group_id,
       user_id,
       case when balance is not null and abs(balance) <= 9999999999.99
            then round(balance::numeric, 2) end as balance,
       case when expense is not null and abs(expense) <= 9999999999.99
            then round(expense::numeric, 2) end as expense
  from public.user_group;

create temp view pg_temp.m002_debt as
select group_id,
       lender_id,
       borrower_id,
       is_paid,
       case when amount is not null and abs(amount) <= 9999999999.99
            then round(amount::numeric, 2) end as amount
  from public.debt;

do $$
declare
  v_bad bigint;
begin
  -- 1. Null, non-finite (NaN/Infinity) and impossible source magnitudes.
  select count(*) into v_bad from public.expense
   where amount is null or not (abs(amount) <= 9999999999.99);
  if v_bad > 0 then raise exception '002 preflight: % invalid expense.amount rows', v_bad; end if;

  select count(*) into v_bad from public.receipt_item
   where price is null or not (abs(price) <= 9999999999.99);
  if v_bad > 0 then raise exception '002 preflight: % invalid receipt_item.price rows', v_bad; end if;

  select count(*) into v_bad from public.expense_split
   where amount is null or not (abs(amount) <= 9999999999.99);
  if v_bad > 0 then raise exception '002 preflight: % invalid expense_split.amount rows', v_bad; end if;

  select count(*) into v_bad from public.user_group
   where balance is null or not (abs(balance) <= 9999999999.99)
      or expense is null or not (abs(expense) <= 9999999999.99);
  if v_bad > 0 then raise exception '002 preflight: % invalid user_group money rows', v_bad; end if;

  select count(*) into v_bad from public.debt
   where amount is null or not (abs(amount) <= 9999999999.99)
      or is_paid is null;
  if v_bad > 0 then raise exception '002 preflight: % invalid debt rows', v_bad; end if;

  -- 2. Rounded values must still fit NUMERIC(12,2).
  select count(*) into v_bad from public.expense
   where case when abs(amount) <= 9999999999.99
              then abs(round(amount::numeric, 2)) > 9999999999.99
              else false end;
  if v_bad > 0 then raise exception '002 preflight: % expense.amount values overflow after rounding', v_bad; end if;

  select count(*) into v_bad from public.receipt_item
   where case when abs(price) <= 9999999999.99
              then abs(round(price::numeric, 2)) > 9999999999.99
              else false end;
  if v_bad > 0 then raise exception '002 preflight: % receipt_item.price values overflow after rounding', v_bad; end if;

  select count(*) into v_bad from public.expense_split
   where case when abs(amount) <= 9999999999.99
              then abs(round(amount::numeric, 2)) > 9999999999.99
              else false end;
  if v_bad > 0 then raise exception '002 preflight: % expense_split.amount values overflow after rounding', v_bad; end if;

  select count(*) into v_bad from public.user_group
   where case when abs(balance) <= 9999999999.99
              then abs(round(balance::numeric, 2)) > 9999999999.99
              else false end
      or case when abs(expense) <= 9999999999.99
              then abs(round(expense::numeric, 2)) > 9999999999.99
              else false end;
  if v_bad > 0 then raise exception '002 preflight: % user_group money values overflow after rounding', v_bad; end if;

  select count(*) into v_bad from public.debt
   where case when abs(amount) <= 9999999999.99
              then abs(round(amount::numeric, 2)) > 9999999999.99
              else false end;
  if v_bad > 0 then raise exception '002 preflight: % debt.amount values overflow after rounding', v_bad; end if;

  -- 3. Positive-only amounts for rows that represent charges/allocations.
  --    Top-level splits are the exception: legacy rows at exactly zero are
  --    preserved when the accounting and item-allocation checks below still
  --    reconcile. Negative splits and zero item splits remain invalid, and
  --    new request DTOs continue to reject zero allocations.
  select count(*) into v_bad from pg_temp.m002_expense where amount <= 0;
  if v_bad > 0 then raise exception '002 preflight: % non-positive expense amounts', v_bad; end if;
  select count(*) into v_bad from pg_temp.m002_receipt_item where price <= 0;
  if v_bad > 0 then raise exception '002 preflight: % non-positive item prices', v_bad; end if;
  select count(*) into v_bad from pg_temp.m002_expense_split where amount < 0;
  if v_bad > 0 then raise exception '002 preflight: % negative split amounts', v_bad; end if;
  select count(*) into v_bad from pg_temp.m002_expense_split
   where receipt_item_id is not null and amount <= 0;
  if v_bad > 0 then raise exception '002 preflight: % non-positive item split amounts', v_bad; end if;
  select count(*) into v_bad from pg_temp.m002_debt where amount <= 0;
  if v_bad > 0 then raise exception '002 preflight: % non-positive debt amounts', v_bad; end if;

  -- 3b. A preserved zero-value top-level allocation must be an accounting no-op:
  --     that user must not also have item splits for the same expense. Item
  --     allocations are detail only and must aggregate to the canonical share.
  select count(*) into v_bad
    from pg_temp.m002_expense_split z
   where z.receipt_item_id is null
     and z.amount = 0
     and exists (
       select 1 from pg_temp.m002_expense_split i
        where i.expense_id = z.expense_id
          and i.user_id = z.user_id
          and i.receipt_item_id is not null
     );
  if v_bad > 0 then raise exception '002 preflight: % zero top-level splits have item allocations', v_bad; end if;

  -- 3c. Member spend is cumulative and must never be negative. A negative
  --     value can be masked by another member's excess in the group total.
  select count(*) into v_bad from pg_temp.m002_user_group where expense < 0;
  if v_bad > 0 then raise exception '002 preflight: % members have negative spend', v_bad; end if;

  -- 4. Expense total equals its canonical top-level splits after conversion.
  select count(*) into v_bad
    from pg_temp.m002_expense e
    left join (
      select expense_id, sum(amount) as amount, count(*) as row_count
        from pg_temp.m002_expense_split
       where receipt_item_id is null
       group by expense_id
    ) s on s.expense_id = e.id
   where coalesce(s.row_count, 0) = 0
      or s.amount is distinct from e.amount;
  if v_bad > 0 then raise exception '002 preflight: % expenses disagree with top-level splits', v_bad; end if;

  -- 5. Each item price equals the sum of its own item splits after conversion.
  select count(*) into v_bad
    from pg_temp.m002_receipt_item i
    left join (
      select receipt_item_id, sum(amount) as amount, count(*) as row_count
        from pg_temp.m002_expense_split
       where receipt_item_id is not null
       group by receipt_item_id
    ) s on s.receipt_item_id = i.id
   where coalesce(s.row_count, 0) = 0
      or s.amount is distinct from i.price;
  if v_bad > 0 then raise exception '002 preflight: % items disagree with item splits', v_bad; end if;

  -- 6. Item prices sum to the expense total where item rows exist.
  select count(*) into v_bad
    from pg_temp.m002_expense e
    left join (
      select expense_id, sum(price) as amount
        from pg_temp.m002_receipt_item
       group by expense_id
    ) i on i.expense_id = e.id
   where i.amount is not null and i.amount is distinct from e.amount;
  if v_bad > 0 then raise exception '002 preflight: % item totals disagree with expense totals', v_bad; end if;

  -- 7. Where item rows exist, item allocations aggregate exactly to canonical
  --    top-level allocations. Expenses without item rows are not compared to a
  --    synthetic zero allocation. A canonical zero row with no item allocation
  --    is an accepted legacy no-op; an item allocation for a missing or zero
  --    canonical user still fails.
  with item_expenses as (
    select distinct expense_id
      from pg_temp.m002_expense_split
     where receipt_item_id is not null
  ), canonical as (
    select expense_id, user_id, sum(amount) as amount
      from pg_temp.m002_expense_split
     where receipt_item_id is null
       and expense_id in (select expense_id from item_expenses)
     group by expense_id, user_id
  ), item_allocated as (
    select expense_id, user_id, sum(amount) as amount
      from pg_temp.m002_expense_split
     where receipt_item_id is not null
     group by expense_id, user_id
  )
  select count(*) into v_bad
    from canonical c full join item_allocated i
      on i.expense_id = c.expense_id and i.user_id = c.user_id
   where coalesce(c.amount, 0) is distinct from coalesce(i.amount, 0)
     and (c.amount > 0 or i.amount is not null);
  if v_bad > 0 then raise exception '002 preflight: % item allocations disagree with canonical splits', v_bad; end if;

  -- 8. Every group's converted balances sum to exact zero, and member spend
  --    totals equal the sum of converted expense amounts for that group.
  select count(*) into v_bad
    from (select group_id
            from pg_temp.m002_user_group
           group by group_id
          having sum(balance) <> 0) bad_group;
  if v_bad > 0 then raise exception '002 preflight: % groups have non-zero balance sums', v_bad; end if;

  with member_spend as (
    select group_id, sum(expense) as amount
      from pg_temp.m002_user_group
     group by group_id
  ), expense_total as (
    select group_id, sum(amount) as amount
      from pg_temp.m002_expense
     group by group_id
  )
  select count(*) into v_bad
    from member_spend m full join expense_total e on e.group_id = m.group_id
   where m.amount is distinct from coalesce(e.amount, 0);
  if v_bad > 0 then raise exception '002 preflight: % group spend totals disagree with expenses', v_bad; end if;

  -- 9. Outstanding debts must represent member balances exactly. Paid rows are
  --    preserved but excluded from the current-debt reconciliation.
  with creditor_owed as (
    select group_id, lender_id as user_id, sum(amount) as amount
      from pg_temp.m002_debt
     where is_paid = false
     group by group_id, lender_id
  ), debtor_owed as (
    select group_id, borrower_id as user_id, sum(amount) as amount
      from pg_temp.m002_debt
     where is_paid = false
     group by group_id, borrower_id
  ), bad_debt as (
    select m.group_id, m.user_id
      from pg_temp.m002_user_group m
      left join creditor_owed c
        on c.group_id = m.group_id and c.user_id = m.user_id
     where m.balance > 0
       and (c.amount is null or c.amount is distinct from m.balance)
    union all
    select m.group_id, m.user_id
      from pg_temp.m002_user_group m
      left join debtor_owed d
        on d.group_id = m.group_id and d.user_id = m.user_id
     where m.balance < 0
       and (d.amount is null or d.amount is distinct from -m.balance)
    union all
    select d.group_id, d.borrower_id
      from pg_temp.m002_debt d
      join pg_temp.m002_user_group b
        on b.group_id = d.group_id and b.user_id = d.borrower_id
      join pg_temp.m002_user_group l
        on l.group_id = d.group_id and l.user_id = d.lender_id
     -- Direction is enforced by the strict check 9b below; keep this
     -- aggregate check limited to the amount itself.
     where d.is_paid = false
       and d.amount <= 0
  )
  select count(*) into v_bad from bad_debt;
  if v_bad > 0 then raise exception '002 preflight: % debts disagree with member balances', v_bad; end if;

  -- 9a. An unpaid debt must have two distinct, existing members. Earlier
  --     joins alone silently dropped debts with a missing endpoint.
  select count(*) into v_bad
    from pg_temp.m002_debt d
   where d.is_paid = false
     and (d.borrower_id = d.lender_id
       or not exists (select 1 from pg_temp.m002_user_group b
                       where b.group_id = d.group_id and b.user_id = d.borrower_id)
       or not exists (select 1 from pg_temp.m002_user_group l
                       where l.group_id = d.group_id and l.user_id = d.lender_id));
  if v_bad > 0 then raise exception '002 preflight: % unpaid debts have invalid participants', v_bad; end if;

  -- 9b. Direction is strict for every unpaid debt: borrower < 0, lender > 0.
  --     Zero-balance endpoints are rejected, not treated as neutral.
  select count(*) into v_bad
    from pg_temp.m002_debt d
    join pg_temp.m002_user_group b
      on b.group_id = d.group_id and b.user_id = d.borrower_id
    join pg_temp.m002_user_group l
      on l.group_id = d.group_id and l.user_id = d.lender_id
   where d.is_paid = false
     and (b.balance >= 0 or l.balance <= 0);
  if v_bad > 0 then raise exception '002 preflight: % unpaid debts disagree with strict balance direction', v_bad; end if;

  -- 10. Historical paid-debt policy (conservative, human-reviewed): paid rows
  --     are preserved but must be structurally valid and must not contradict
  --     current balance direction. They are NOT re-reconciled as current debt.
  select count(*) into v_bad
    from pg_temp.m002_debt d
   where d.is_paid = true
     and (d.amount <= 0
       or d.borrower_id = d.lender_id
       or not exists (select 1 from pg_temp.m002_user_group b
                       where b.group_id = d.group_id and b.user_id = d.borrower_id)
       or not exists (select 1 from pg_temp.m002_user_group l
                       where l.group_id = d.group_id and l.user_id = d.lender_id)
       or exists (select 1 from pg_temp.m002_user_group b
                   where b.group_id = d.group_id and b.user_id = d.borrower_id
                     and b.balance > 0)
       or exists (select 1 from pg_temp.m002_user_group l
                   where l.group_id = d.group_id and l.user_id = d.lender_id
                     and l.balance < 0));
  if v_bad > 0 then raise exception '002 preflight: % paid debt rows violate historical policy', v_bad; end if;

  raise notice '002 preflight passed; converting six monetary columns to numeric(12,2)';
end
$$;

drop view if exists pg_temp.m002_debt;
drop view if exists pg_temp.m002_user_group;
drop view if exists pg_temp.m002_expense_split;
drop view if exists pg_temp.m002_receipt_item;
drop view if exists pg_temp.m002_expense;

alter table public.expense
  alter column amount type numeric(12,2)
  using round(amount::numeric, 2);

alter table public.receipt_item
  alter column price type numeric(12,2)
  using round(price::numeric, 2);

alter table public.expense_split
  alter column amount type numeric(12,2)
  using round(amount::numeric, 2);

alter table public.user_group
  alter column balance type numeric(12,2)
  using round(balance::numeric, 2);

alter table public.user_group
  alter column expense type numeric(12,2)
  using round(expense::numeric, 2);

alter table public.debt
  alter column amount type numeric(12,2)
  using round(amount::numeric, 2);

commit;

-- Post-migration verification (read-only; must return the expected types):
--
--   select table_name, column_name, data_type, numeric_precision, numeric_scale
--     from information_schema.columns
--    where table_schema = 'public'
--      and ((table_name = 'expense' and column_name = 'amount')
--        or (table_name = 'receipt_item' and column_name = 'price')
--        or (table_name = 'expense_split' and column_name = 'amount')
--        or (table_name = 'user_group' and column_name in ('balance', 'expense'))
--        or (table_name = 'debt' and column_name = 'amount'))
--    order by table_name, column_name;
--   -- Every row must report numeric / 12 / 2.
--
--   select count(*) as imbalanced_groups
--     from (select group_id from public.user_group
--            group by group_id having sum(balance) <> 0) g;
--   -- Expected: 0.
--
--   select count(*) from public.debt where amount is null;
--   -- Expected: 0. NUMERIC(12,2) cannot store NaN/Infinity.
--
-- RLS / service role:
--   RLS policies are unchanged by this migration. A service-role backend still
--   bypasses RLS, so backend authorization remains mandatory.

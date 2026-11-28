-- Companion to 002_expense_money_numeric.sql: PREPARED ONLY, READ ONLY.
-- This script only creates a report function; it does not convert any column
-- and must never be treated as an automatic repair. Run it before migration
-- 002 and review every returned row. Operators decide whether to correct,
-- quarantine or accept each discrepancy. No financial row is modified.
--
-- Usage (after applying this file to the target database):
--   select * from public.expense_money_002_reconciliation_report()
--    order by check_name, group_id, entity_id;
--
-- `accepted_zero_top_level_split` is informational: legacy zero allocations
-- are allowed only when no item allocation exists for the same user/expense
-- and every other invariant still reconciles. `zero_top_level_split_with_item_allocation`
-- is a blocker. Run the report again after 002; numeric columns are accepted by
-- the same expressions and remaining rows indicate data that needs follow-up review.

create or replace function public.expense_money_002_reconciliation_report()
returns table (
  check_name text,
  entity_id uuid,
  group_id uuid,
  detail jsonb
)
language sql
stable
security invoker
set search_path = public
as $$
with converted_expense as (
  select id,
         group_id,
         case when amount is not null and abs(amount) <= 9999999999.99
              then round(amount::numeric, 2) end as amount
    from public.expense
), converted_item as (
  select id,
         expense_id,
         case when price is not null and abs(price) <= 9999999999.99
              then round(price::numeric, 2) end as price
    from public.receipt_item
), converted_split as (
  select id,
         expense_id,
         receipt_item_id,
         user_id,
         case when amount is not null and abs(amount) <= 9999999999.99
              then round(amount::numeric, 2) end as amount
    from public.expense_split
), converted_member as (
  select group_id,
         user_id,
         case when balance is not null and abs(balance) <= 9999999999.99
              then round(balance::numeric, 2) end as balance,
         case when expense is not null and abs(expense) <= 9999999999.99
              then round(expense::numeric, 2) end as expense
    from public.user_group
), converted_debt as (
  select group_id,
         lender_id,
         borrower_id,
         is_paid,
         case when amount is not null and abs(amount) <= 9999999999.99
              then round(amount::numeric, 2) end as amount
    from public.debt
), issues as (
  select 'invalid_expense_amount'::text as check_name,
         e.id as entity_id,
         e.group_id as group_id,
         jsonb_build_object('amount', e.amount) as detail
    from public.expense e
   where e.amount is null or not (abs(e.amount) <= 9999999999.99)
  union all
  select 'invalid_receipt_item_price', i.id, null::uuid,
         jsonb_build_object('price', i.price)
    from public.receipt_item i
   where i.price is null or not (abs(i.price) <= 9999999999.99)
  union all
  select 'invalid_expense_split_amount', s.id, null::uuid,
         jsonb_build_object('amount', s.amount)
    from public.expense_split s
   where s.amount is null or not (abs(s.amount) <= 9999999999.99)
  union all
  select 'invalid_user_group_money', null::uuid, m.group_id,
         jsonb_build_object('user_id', m.user_id, 'balance', m.balance, 'expense', m.expense)
    from public.user_group m
   where m.balance is null or not (abs(m.balance) <= 9999999999.99)
      or m.expense is null or not (abs(m.expense) <= 9999999999.99)
  union all
  select 'invalid_debt', null::uuid, d.group_id,
         jsonb_build_object('lender_id', d.lender_id, 'borrower_id', d.borrower_id,
                            'amount', d.amount, 'is_paid', d.is_paid)
    from public.debt d
   where d.amount is null or not (abs(d.amount) <= 9999999999.99)
      or d.is_paid is null
  union all
  -- Accepted legacy no-op allocations are reported for human review, not as
  -- automatic repairs. A zero row that also has item allocations is a blocker.
  select 'accepted_zero_top_level_split', s.id, e.group_id,
          jsonb_build_object('user_id', s.user_id, 'amount', s.amount,
                             'item_allocation', coalesce((
                               select sum(i.amount) from converted_split i
                                where i.expense_id = s.expense_id
                                  and i.user_id = s.user_id
                                  and i.receipt_item_id is not null
                             ), 0))
     from converted_split s
     join public.expense e on e.id = s.expense_id
    where s.receipt_item_id is null and s.amount = 0
   union all
  select 'zero_top_level_split_with_item_allocation', s.id, e.group_id,
          jsonb_build_object('user_id', s.user_id, 'item_allocation',
                             (select sum(i.amount) from converted_split i
                               where i.expense_id = s.expense_id
                                 and i.user_id = s.user_id
                                 and i.receipt_item_id is not null))
     from converted_split s
     join public.expense e on e.id = s.expense_id
    where s.receipt_item_id is null and s.amount = 0
      and exists (select 1 from converted_split i
                   where i.expense_id = s.expense_id
                     and i.user_id = s.user_id
                     and i.receipt_item_id is not null)
   union all
  select 'rounded_expense_overflow', e.id, e.group_id,
         jsonb_build_object('amount', e.amount, 'rounded', round(e.amount::numeric, 2))
    from public.expense e
   where e.amount is not null
     and case when abs(e.amount) <= 9999999999.99
              then abs(round(e.amount::numeric, 2)) > 9999999999.99
              else false end
  union all
  select 'rounded_item_overflow', i.id, null::uuid,
         jsonb_build_object('price', i.price, 'rounded', round(i.price::numeric, 2))
    from public.receipt_item i
   where i.price is not null
     and case when abs(i.price) <= 9999999999.99
              then abs(round(i.price::numeric, 2)) > 9999999999.99
              else false end
  union all
  select 'rounded_split_overflow', s.id, null::uuid,
         jsonb_build_object('amount', s.amount, 'rounded', round(s.amount::numeric, 2))
    from public.expense_split s
   where s.amount is not null
     and case when abs(s.amount) <= 9999999999.99
              then abs(round(s.amount::numeric, 2)) > 9999999999.99
              else false end
  union all
  select 'rounded_member_overflow', null::uuid, m.group_id,
         jsonb_build_object('user_id', m.user_id, 'balance', m.balance, 'expense', m.expense)
    from public.user_group m
   where m.balance is not null
     and case when abs(m.balance) <= 9999999999.99
              then abs(round(m.balance::numeric, 2)) > 9999999999.99
              else false end
      or m.expense is not null
     and case when abs(m.expense) <= 9999999999.99
              then abs(round(m.expense::numeric, 2)) > 9999999999.99
              else false end
  union all
  select 'rounded_debt_overflow', null::uuid, d.group_id,
         jsonb_build_object('amount', d.amount, 'rounded', round(d.amount::numeric, 2))
    from public.debt d
   where d.amount is not null
     and case when abs(d.amount) <= 9999999999.99
              then abs(round(d.amount::numeric, 2)) > 9999999999.99
              else false end
  union all
  -- Individual rounding deltas: every row whose stored float is not exact cents.
  select 'expense_rounding_delta', e.id, e.group_id,
         jsonb_build_object('original', e.amount, 'converted', e.amount::numeric,
                            'delta', e.amount::numeric - round(e.amount::numeric, 2))
    from public.expense e
   where e.amount is not null and abs(e.amount) <= 9999999999.99
     and round(e.amount::numeric, 2) <> e.amount::numeric
  union all
  select 'item_rounding_delta', i.id, null::uuid,
         jsonb_build_object('original', i.price, 'converted', round(i.price::numeric, 2),
                            'delta', round(i.price::numeric, 2) - i.price::numeric)
    from public.receipt_item i
   where i.price is not null and abs(i.price) <= 9999999999.99
     and round(i.price::numeric, 2) <> i.price::numeric
  union all
  select 'split_rounding_delta', s.id, null::uuid,
         jsonb_build_object('original', s.amount, 'converted', round(s.amount::numeric, 2),
                            'delta', round(s.amount::numeric, 2) - s.amount::numeric)
    from public.expense_split s
   where s.amount is not null and abs(s.amount) <= 9999999999.99
     and round(s.amount::numeric, 2) <> s.amount::numeric
  union all
  select 'debt_rounding_delta', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'original', d.amount, 'converted', round(d.amount::numeric, 2),
                            'delta', round(d.amount::numeric, 2) - d.amount::numeric)
    from public.debt d
   where d.amount is not null and abs(d.amount) <= 9999999999.99
     and round(d.amount::numeric, 2) <> d.amount::numeric
  union all
  select 'expense_vs_top_level_splits', e.id, e.group_id,
         jsonb_build_object('expense_amount', e.amount, 'split_amount', s.amount,
                            'split_rows', s.row_count)
    from converted_expense e
    left join (
      select expense_id, sum(amount) as amount, count(*) as row_count
        from converted_split
       where receipt_item_id is null
       group by expense_id
    ) s on s.expense_id = e.id
   where coalesce(s.row_count, 0) = 0 or s.amount is distinct from e.amount
  union all
  select 'item_vs_item_splits', i.id, e.group_id,
         jsonb_build_object('price', i.price, 'item_split_amount', s.amount,
                            'split_rows', s.row_count)
    from converted_item i
    left join public.expense e on e.id = i.expense_id
    left join (
      select receipt_item_id, sum(amount) as amount, count(*) as row_count
        from converted_split
       where receipt_item_id is not null
       group by receipt_item_id
    ) s on s.receipt_item_id = i.id
   where coalesce(s.row_count, 0) = 0 or s.amount is distinct from i.price
  union all
  select 'item_total_vs_expense', e.id, e.group_id,
         jsonb_build_object('expense_amount', e.amount, 'item_total', i.amount)
    from converted_expense e
    left join (
      select expense_id, sum(price) as amount
        from converted_item
       group by expense_id
    ) i on i.expense_id = e.id
   where i.amount is not null and i.amount is distinct from e.amount
  union all
  select 'item_allocation_vs_canonical', coalesce(c.expense_id, i.expense_id),
         e.group_id,
         jsonb_build_object('user_id', coalesce(c.user_id, i.user_id),
                            'canonical_amount', c.amount, 'item_amount', i.amount)
    from (
      select expense_id, user_id, sum(amount) as amount
        from converted_split
       where receipt_item_id is null
         and expense_id in (select distinct expense_id from converted_split
                             where receipt_item_id is not null)
       group by expense_id, user_id
    ) c
    full join (
      select expense_id, user_id, sum(amount) as amount
        from converted_split
       where receipt_item_id is not null
       group by expense_id, user_id
    ) i on i.expense_id = c.expense_id and i.user_id = c.user_id
    left join converted_expense e on e.id = coalesce(c.expense_id, i.expense_id)
   where coalesce(c.amount, 0) is distinct from coalesce(i.amount, 0)
     and (c.amount > 0 or i.amount is not null)
  union all
  select 'group_balance_not_zero', null::uuid, m.group_id,
         jsonb_build_object('balance_sum', m.amount)
    from (
      select group_id, sum(balance) as amount
        from converted_member
       group by group_id
      having sum(balance) <> 0
    ) m
  union all
  select 'group_spend_not_expense_total', null::uuid, m.group_id,
         jsonb_build_object('member_spend', m.amount, 'expense_total', e.amount)
    from (
      select group_id, sum(expense) as amount
        from converted_member
       group by group_id
    ) m
    full join (
      select group_id, sum(amount) as amount
        from converted_expense
       group by group_id
    ) e on e.group_id = m.group_id
   where m.amount is distinct from coalesce(e.amount, 0)
  union all
  select 'debt_vs_creditor_balance', null::uuid, m.group_id,
         jsonb_build_object('user_id', m.user_id, 'balance', m.balance,
                            'owed_to_member', c.amount)
    from converted_member m
    left join (
      select group_id, lender_id as user_id, sum(amount) as amount
        from converted_debt
       where is_paid = false
       group by group_id, lender_id
    ) c on c.group_id = m.group_id and c.user_id = m.user_id
   where m.balance > 0 and (c.amount is null or c.amount is distinct from m.balance)
  union all
  select 'debt_vs_debtor_balance', null::uuid, m.group_id,
         jsonb_build_object('user_id', m.user_id, 'balance', m.balance,
                            'owed_by_member', d.amount)
    from converted_member m
    left join (
      select group_id, borrower_id as user_id, sum(amount) as amount
        from converted_debt
       where is_paid = false
       group by group_id, borrower_id
    ) d on d.group_id = m.group_id and d.user_id = m.user_id
   where m.balance < 0 and (d.amount is null or d.amount is distinct from -m.balance)
  union all
  -- Cumulative member spend must never be negative.
  select 'negative_member_spend', null::uuid, m.group_id,
         jsonb_build_object('user_id', m.user_id, 'expense', m.expense)
    from converted_member m
   where m.expense < 0
  union all
  -- Unpaid debt endpoints must be distinct and both be real group members.
  select 'unpaid_self_debt', null::uuid, d.group_id,
         jsonb_build_object('user_id', d.borrower_id, 'amount', d.amount)
    from converted_debt d
   where d.is_paid = false and d.borrower_id = d.lender_id
  union all
  select 'unpaid_debt_missing_member', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'amount', d.amount)
    from converted_debt d
   where d.is_paid = false
     and (not exists (select 1 from converted_member b
                       where b.group_id = d.group_id and b.user_id = d.borrower_id)
       or not exists (select 1 from converted_member l
                       where l.group_id = d.group_id and l.user_id = d.lender_id))
  union all
  -- Strict direction: borrower < 0 and lender > 0, including zero endpoints.
  select 'unpaid_debt_zero_borrower_balance', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'borrower_balance', b.balance)
    from converted_debt d
    join converted_member b on b.group_id = d.group_id and b.user_id = d.borrower_id
   where d.is_paid = false and b.balance = 0
  union all
  select 'unpaid_debt_zero_lender_balance', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'lender_balance', l.balance)
    from converted_debt d
    join converted_member l on l.group_id = d.group_id and l.user_id = d.lender_id
   where d.is_paid = false and l.balance = 0
  union all
  select 'unpaid_debt_positive_borrower_balance', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'borrower_balance', b.balance)
    from converted_debt d
    join converted_member b on b.group_id = d.group_id and b.user_id = d.borrower_id
   where d.is_paid = false and b.balance > 0
  union all
  select 'unpaid_debt_negative_lender_balance', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'lender_balance', l.balance)
    from converted_debt d
    join converted_member l on l.group_id = d.group_id and l.user_id = d.lender_id
   where d.is_paid = false and l.balance < 0
  union all
  select 'debt_direction_invalid', null::uuid, d.group_id,
         jsonb_build_object('borrower_id', d.borrower_id, 'lender_id', d.lender_id,
                            'borrower_balance', b.balance, 'lender_balance', l.balance)
    from converted_debt d
    join converted_member b on b.group_id = d.group_id and b.user_id = d.borrower_id
    join converted_member l on l.group_id = d.group_id and l.user_id = d.lender_id
   where d.is_paid = false
     and (d.amount <= 0 or b.balance > 0 or l.balance < 0)
  union all
  -- Historical paid debt is preserved, but must satisfy the conservative
  -- reviewed policy: positive amount, real distinct endpoints, and no
  -- contradiction of current balance direction.
  select 'paid_debt_history_invalid', null::uuid, d.group_id,
         jsonb_build_object(
           'borrower_id', d.borrower_id, 'lender_id', d.lender_id, 'amount', d.amount,
           'borrower_balance', (select b.balance from converted_member b
                                 where b.group_id = d.group_id and b.user_id = d.borrower_id),
           'lender_balance', (select l.balance from converted_member l
                               where l.group_id = d.group_id and l.user_id = d.lender_id))
    from converted_debt d
   where d.is_paid = true
     and (d.amount <= 0 or d.borrower_id = d.lender_id
       or not exists (select 1 from converted_member b
                       where b.group_id = d.group_id and b.user_id = d.borrower_id)
       or not exists (select 1 from converted_member l
                       where l.group_id = d.group_id and l.user_id = d.lender_id)
       or exists (select 1 from converted_member b
                   where b.group_id = d.group_id and b.user_id = d.borrower_id
                     and b.balance > 0)
       or exists (select 1 from converted_member l
                   where l.group_id = d.group_id and l.user_id = d.lender_id
                     and l.balance < 0))
)
select check_name, entity_id, group_id, detail
  from issues;
$$;

revoke all on function public.expense_money_002_reconciliation_report() from public;
grant execute on function public.expense_money_002_reconciliation_report()
  to authenticated, service_role;

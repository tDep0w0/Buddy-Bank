#!/usr/bin/env bash
# Emits SQL only. Never opens a connection or reads credentials.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cat "$root/supabase/test-setup/000_clean_app_schema.sql"
for migration in \
  001_add_expense_created_by.sql \
  002_expense_money_numeric.sql \
  003_protect_financial_history_on_account_deletion.sql \
  004_expense_rls_grants_proposal.sql \
  005_harden_rpcs.sql \
  006_private_receipt_storage.sql \
  007_settlements.sql \
  009_expense_create_requests.sql \
  010_expense_occurrence_date.sql \
  011_group_lifecycle.sql \
  012_expense_payers_and_rules.sql \
  013_expense_refunds.sql \
  014_friendship_lifecycle.sql \
  015_direct_expense_context.sql \
  016_settlement_lifecycle.sql \
  017_financial_activity.sql \
  018_pending_financial_lifecycle_guards.sql \
  create_avatars_bucket.sql; do
  printf '\n-- File: %s\n' "$migration"
  cat "$root/supabase/sql/$migration"
done

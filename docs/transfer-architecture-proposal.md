# P1.1 Transfer architecture proposal

Status: **design only. No migration, no data change.** To be validated before implementation.

## 1. Current model (inspected)

- `public.accounts`: one row per account; `opening_balance numeric(18,2)`, `currency`, `archived`.
- `public.transactions`: one row per money movement on **one** account. `kind` is `income` or `expense` only
  (check constraint in migration 005). `amount > 0`, `account_id`, `category_id`, `occurred_on`.
- Balances are derived, not stored: balance = opening + sum(income) - sum(expense) for the account
  (`dashboard_summary` in migration 011).
- Cash flow and category totals filter on `kind`, so every ledger row counts as income or expense.

**Consequence:** a move between two of the household's accounts can only be recorded as an expense in one
account and an income in the other. Both totals are inflated by the transfer amount, and the expense
category reports include it. This is the defect in P1.1.

## 2. Options considered

| Option | Description | Assessment |
|---|---|---|
| A. Transfer as a new `kind` in `transactions` | Add `kind = 'transfer'` with two rows or a pair link | Every existing `kind` filter (income, expense, categories, planned vs actual, guidance) would need review. High regression risk on working financial logic. |
| **B. Separate `account_transfers` table (recommended)** | One row per transfer, source and destination account, no rows in `transactions` | Income, expense, category and savings totals are untouched by construction. Balances add transfer terms. Smallest change to proven logic. |
| C. Two linked ledger rows with a `transfer_group` column | Keep both in `transactions`, exclude them by flag | Same filter-audit risk as A. Rejected. |

Recommendation: **Option B.**

## 3. Proposed representation (Option B)

```text
account_transfers
  id                uuid pk
  household_id      uuid not null
  from_account_id   uuid not null
  to_account_id     uuid not null
  amount            numeric(18,2) not null check (amount > 0)
  currency          text not null  -- must equal both accounts' currency (no FX)
  occurred_on       date not null
  memo              text check (char_length(memo) <= 200)
  client_key        uuid            -- idempotency, unique per household when set
  recorded_by       uuid not null references auth.users(id)
  created_at        timestamptz default now()
  reversed_at       timestamptz     -- null while active; rows are never deleted
  reversed_by       uuid
  check (from_account_id <> to_account_id)
  foreign key (household_id, from_account_id) references accounts (household_id, id)
  foreign key (household_id, to_account_id)   references accounts (household_id, id)
```

- Composite foreign keys make a transfer between accounts of different households impossible at the database
  level. This needs a unique index on `accounts (household_id, id)`, which is additive.
- Same-currency is enforced in the writer function and by a check trigger.
- `unique (household_id, client_key) where client_key is not null` gives double-submit protection, as
  `record_transaction` does.

## 4. Balances

Account balance (dashboard and any account view):

`opening + Σ income - Σ expense + Σ transfers in (active) - Σ transfers out (active)`

- Within one currency, transfers net to zero across the household. So **household cash by currency,
  net worth and savings totals do not change** when transfers are introduced, except where a transfer is
  now correctly separated from spending.
- Per-account balances change, which is the intended fix.
- Reversed transfers (`reversed_at` set) are excluded everywhere.

## 5. Cash flow, expense and reporting

- Income and expense totals, category totals, planned vs actual, vehicle and gas spend read only
  `transactions`. They do not change, and transfers are excluded automatically.
- The dashboard gains one line, "Moved between your accounts", with count and total. It is outside income,
  expense and cash flow.
- No "savings" figure is inferred from transfers (no change to the savings rules).

## 6. Transaction history presentation

- The ledger list merges `transactions` and `account_transfers` by date. A transfer row reads
  "Moved £X from Account A to Account B", styled as neutral, not as income or expense.
- Transfer rows have no category and no payment method. They cannot be edited through the expense form.
- Filters by category or kind exclude transfers. A new "Transfers" filter may be added.

## 7. Editing, reversal and deletion

- **No hard delete.** Deleting a transfer would silently change historical balances.
- **Correction = reversal + new record.** `reverse_transfer(id, reason)` sets `reversed_at` and writes an
  audit entry. The user then records the corrected transfer. Both stay visible in history.
- Editing amount, date, or accounts is not offered in v1. This keeps the audit trail exact.
- Reversal is allowed for the recorder and for Owner and Admin. Viewers cannot reverse. (Open decision in
  section 11.)

## 8. Insufficient balance

- Existing expenses are not blocked when an account goes negative. Transfers follow the same rule for
  consistency, with a visible warning in the UI when the source balance would become negative.
- A hard block would be a product decision. Listed in section 11.

## 9. Historical data compatibility

- No existing `transactions` row is changed or deleted.
- Users who previously recorded a movement as an expense plus an income cannot be identified reliably
  by the database. No automatic conversion is proposed.
- Optional later step (not part of this change): a user-driven "convert these two rows to a transfer" action.
  It would write a transfer and mark the two source rows as converted, with reversal available. Not in scope
  here.
- Migration adds a new table and a unique index only. It is additive and reversible by dropping the table
  after its data is confirmed unused.

## 10. RLS, household isolation and grants

- `alter table account_transfers enable row level security`.
- Select policy: `is_active_member(household_id)`, the same as other financial tables.
- No insert, update or delete grant to `authenticated` or `anon`. Writes only through two `security definer`
  functions with `set search_path = ''`:
  - `record_transfer(p_household, p_from, p_to, p_amount, p_occurred, p_memo, p_client_key)`:
    caller must not be Viewer; both accounts must be in `p_household`, not archived, same currency,
    and different; idempotent on `client_key`.
  - `reverse_transfer(p_transfer, p_reason)`: caller must be a non-Viewer active member of the transfer's
    household; the transfer must not already be reversed.
- `revoke all ... from public, anon` on both functions, then `grant execute ... to authenticated`
  (this is the lesson from migration 012).
- The composite foreign keys mean cross-household transfers cannot be written even by a buggy function.

## 11. Open decisions (for the owner)

1. Negative balances: allow with warning (proposed, consistent with expenses) or block?
2. Who may reverse a transfer: recorder plus Owner and Admin (proposed), or Owner only?
3. Confirm that cross-currency transfers are out of scope for this change (proposed: out of scope).

## 12. Tests planned (to implement after approval)

- SQL (`supabase/tests/rls_transfers.sql`, roll back): normal transfer; same-account refused; cross-household
  account refused (both directions); currency mismatch refused; Viewer refused; duplicate `client_key` returns
  the original; reversal excludes the transfer from balances; double reversal refused; anonymous refused;
  non-member refused; no change to `transactions` totals.
- JavaScript (`tests/dashboard.test.js` extension): balance with transfers in and out; reversed transfer
  ignored; net worth and cash-by-currency unchanged by a same-currency transfer; income and expense totals
  unchanged.
- Browser (P1.2): record transfer, see both balances change, reverse it, see balances restore.

## 13. Not included in this change

Cross-currency transfers, scheduled transfers, transfers to external (non-household) accounts, historical
conversion of past expense-plus-income pairs, and any change to payroll or savings recommendations.

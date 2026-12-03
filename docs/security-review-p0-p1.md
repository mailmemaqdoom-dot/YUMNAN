# Security review: SECURITY DEFINER functions and demo-data separation (P0/P1 remediation)

Date: 4 December 2026. Method: read-only. Production catalogue queried through the read-only SQL path, and
function bodies read from `supabase/migrations/001` to `011`. No production data was read or changed.

## 1. Scope

- 73 `public` functions that are `SECURITY DEFINER`, executable by `authenticated`, and not in the
  anonymous-execute set (after migration 012).
- Checked for: a membership or role check; whether the household is derived from the record rather than
  trusted from a parameter; that linked entities (accounts, categories, transactions) belong to the same
  household; `search_path`; grants.

## 2. Results

| Group | Functions (examples) | Finding |
|---|---|---|
| Membership and role administration | `create_invitation`, `accept_invitation`, `revoke_invitation`, `change_member_role`, `set_member_permission`, `remove_member`, `leave_household` | Sound. Role rules: only Owner sets Admin or permissions; Admin with `manageMembers` moves Member and Viewer only; Owner cannot be changed or removed; invitations are token-hashed, expire, and require a confirmed matching email. |
| Gas writers | `add_lpg_connection`, `update_lpg_connection`, `add_lpg_cylinder`, `add_lpg_refill`, `add_png_reading`, `update_png_reading`, status and reveal functions | Sound. The household is read from the parent row, not the caller. Accounts are checked against the household (`accounts where id = p_account and household_id = …`). Consumer-number reveal requires `can_manage_gas`. |
| Vehicle and fuel writers | `add_fuel_record`, `link_vehicle_expense`, `link_maintenance_expense`, `create_maintenance_expense` | Sound. Linked transactions must match the household (`transactions where id = p_transaction and household_id = h`) and kind. Accounts and categories are checked. |
| Ledger writer | `record_transaction` | Sound. Viewer refused. Account must be in the household and not archived. Category must be usable in the household. |
| Read aggregates | `dashboard_summary`, `category_totals`, `gas_actual_spend`, `vehicle_cost_totals`, `vehicle_fuel_intervals`, `lpg_cylinder_intervals` | Sound. Membership check on the requested household before any aggregation. |
| Capability helpers | `has_capability`, `is_active_member`, `member_role`, `can_manage_gas`, `can_manage_vehicles` | Sound. Each filters `status = 'active'` and uses `auth.uid()`. |
| Reference helpers | `category_usable` | **Low. Hardening only.** No membership check. Returns whether a category is visible to a household the caller names. Category IDs are random UUIDs, so this is not practically enumerable, and system categories are public. Not changed. Reconsider if category IDs ever become guessable. |
| Reference helpers | `is_fuel_category`, `fuel_category_for` | Sound. Read only system categories; no household data. |

No function was found that lets a signed-in user read or write another household's records.

## 3. Changes made

- Migration 012 (already applied and committed): removed PUBLIC and anon execute from the ten gas functions.
  See `supabase/tests/rls_gas_grants.sql`.
- No other change. The remaining 73 functions were not changed because no vulnerability was confirmed.

## 4. Advisor status

- `0028` anonymous SECURITY DEFINER executable: cleared after migration 012.
- `0029` signed-in SECURITY DEFINER executable: 73 remaining warnings, reviewed as above. They are the
  intended RPC surface. Narrowing them would mean moving logic out of definer functions, which is a larger
  change with its own regression risk. Recommended: keep, and address through the RLS and function test
  suites rather than by revoking.

## 5. Demo-data separation (P1.3), static review

- Demo and preview data live in browser storage only (`app/households.js`). Preview writes only its own
  store key; demo writes only the main local store.
- Demo reset (`Y.resetDemo`, `Y.previewResetData`) removes only local storage keys. It does not call the cloud.
- `clearDeviceData` (`app/app.js`) removes only `yumnan.*` local keys. Cloud household data lives on the
  server and is not deleted by it. This is intended, and the on-screen message should say so (check in P1.2).
- Cloud screens call `Y.cloud.rpc` or `Y.cloud.select`. Demo screens use the in-memory state. No demo write
  path was found that reaches the cloud.

**Not verified:** a signed-in browser session. The separation is structural in the code, not yet proven by
an end-to-end test. Required tests are listed in `docs/transfer-architecture-proposal.md` section 12 and the
P1.2 journeys.

## 6. Open items

- P0.2 manual authentication testing by the owner (not started by the assistant).
- Backup export and restore test (see `docs/backup-and-recovery.md`).
- Transfer model implementation after owner decisions (see `docs/transfer-architecture-proposal.md` section 11).

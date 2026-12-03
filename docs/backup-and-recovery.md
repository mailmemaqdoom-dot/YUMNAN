# Backup and recovery procedure (Supabase project yumnan-production)

Status: procedure documented. **No export or restore has been performed yet.** A restore must not be
described as verified until the test in section 6 has been run and its evidence recorded.

## 1. What the platform provides on the Free Plan

Source: https://supabase.com/docs/guides/platform/backups (read 4 December 2026).

- Daily automated backups are listed for **Pro, Team and Enterprise** plans. The page does not list them for
  Free, and gives no Free-plan retention.
- Point-in-time recovery is a **paid add-on** (Pro, Team, Enterprise). It is not available on Free.
- For Free projects the page recommends exporting regularly with the Supabase CLI `db dump` command and
  keeping off-site copies.

Check the project's Database > Backups page in the dashboard. If it shows no backups, treat the
manual export below as the only backup.

## 2. What can and cannot be backed up

| Item | Can be exported | Notes |
|---|---|---|
| Schema (tables, functions, policies, grants) | Yes | `db dump` / `pg_dump --schema-only` |
| Application data in `public` (households, transactions, accounts, vehicles, gas records, audit trail) | Yes | `db dump --data-only` or full dump |
| Auth users and password hashes (`auth` schema) | Yes, but sensitive | Dump only with explicit need; store encrypted; never commit |
| Storage objects | Not applicable | The application does not use Supabase Storage (no `storage.` references in migrations) |
| Point-in-time state between exports | No on Free | Recovery point is the last export |
| Supabase platform configuration (Auth settings, redirect URLs, email templates, project settings) | No (not in the database dump) | Record these manually in a private note; they are not in this repository |
| Cloudflare Pages deployment | Not needed for data | Source is in GitHub; the deployment can be rebuilt from `main` |

## 3. How to export safely (run by the project owner)

The database connection string and password are secrets. They must not be pasted into chat, committed,
or stored in the repository. The owner runs the export on their own machine.

Recommended, with the Supabase CLI or `pg_dump` installed locally, using the connection string from the
dashboard (Connect):

```powershell
# Full logical dump (schema and data) of the public and auth schemas, custom format for pg_restore.
pg_dump "<connection-string-from-dashboard>" --format=custom --no-owner --no-privileges --schema=public --schema=auth --file "$HOME\yumnan-backups\yumnan-YYYYMMDD.dump"
```

Rules for the export:

1. Store dumps outside the repository, in an encrypted location (for example an encrypted drive or
   password-protected archive). Dumps contain personal and financial data.
2. Keep at least two copies in different places. Delete old copies on the schedule you choose.
3. Record the date, the file size and a SHA-256 hash (`Get-FileHash`) in a private log. Do not put the hash
   of a file containing personal data in the repository.
4. Run an export before each controlled pilot phase, before each migration, and at least weekly while the
   pilot runs.

## 4. Verifying a backup is complete

- `pg_restore --list <file>` must list the expected tables, including `households`, `transactions`,
  `accounts`, `lpg_refills`, `png_readings`, `vehicles`, `fuel_records` and `audit_logs`.
- Compare row counts of the key tables with the live database (read-only query, run by the owner or with the
  assistant's read-only SQL), for example `select count(*) from public.transactions;`.
- A dump that cannot be listed is not a backup.

## 5. Recovery procedure (for documentation; not yet tested)

Restore only into an isolated PostgreSQL instance, never into `yumnan-production`:

1. Create an empty PostgreSQL 15 instance on a machine the owner controls (local install or a free
   container). Do not create a new Supabase project.
2. Create the Supabase roles the schema expects (`anon`, `authenticated`, `service_role`) before restoring,
   because the migrations and policies reference them. Create the `auth.users` table shape if restoring only
   `public`.
3. `pg_restore --no-owner --no-privileges --dbname <local-db> <file>`.
4. Check: row counts match the export log; `select count(*) from pg_policies where schemaname = 'public';`
   matches the expected policy count; `select count(*) from pg_proc join pg_namespace n on n.oid = pronamespace
   where nspname = 'public' and prosecdef;` matches the expected definer-function count.
5. Check financial integrity: for each account, opening balance plus ledger income minus expense must
   equal the dashboard balance computed from the restored data.
6. Record the result, including any mismatch, in a private log.

Recovering into the live project would mean replacing production data. That is a destructive action and
requires the owner's explicit decision at the time, with a fresh export taken first.

## 6. Restore test status

| Step | Status |
|---|---|
| Plan capabilities checked against official page | Done (4 December 2026) |
| Export of production | **Not done.** Needs the owner's connection string; the assistant does not handle it. |
| Completeness check of an export | Not done (depends on export) |
| Restore into an isolated PostgreSQL | **Not done.** No PostgreSQL or Supabase CLI is installed on the development machine. |
| Integrity check after restore | Not done |

Next action for the owner: run the export in section 3 and confirm the file opens with `pg_restore --list`.
The assistant can then run the restore test in an isolated local PostgreSQL if the owner approves installing
it.

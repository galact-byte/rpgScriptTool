# Database Guidelines

> Local persistence patterns for this project.

---

## Overview

Persistence is a **local SQLite database** accessed through the pure-Go
driver `modernc.org/sqlite` (imported blank; driver name is `"sqlite"`).
There is **no ORM** — all access is hand-written `database/sql` against a
single `*storedb.DB` wrapper (`internal/storedb/db.go`).

Default DB location: `%AppData%/rpgScriptTool/data.db`
(via `os.UserConfigDir()`); `Open("")` creates the directory and file.

The database is **optional**: if `Open` fails, the app degrades to a pure
in-memory index (`appstate.New` sets `db = nil`). Because of this, **every
`*DB` method must guard `if d == nil`** and return a safe zero value or the
sentinel error `fmt.Errorf("数据库不可用")`.

Connection setup (see `storedb.Open`):
- DSN pragmas: `busy_timeout(5000)`, `journal_mode(WAL)`,
  `synchronous(NORMAL)`.
- `conn.SetMaxOpenConns(1)` — writes are serialized; combined with an
  internal `sync.Mutex` this is enough for the app's low write volume.

---

## Query Patterns

- Use `?` placeholders — never string-concatenate values into SQL.
- Every method locks `d.mu` (`d.mu.Lock(); defer d.mu.Unlock()`) before
  touching `d.conn`; read-only methods lock too (single connection).
- Upserts use `ON CONFLICT(<pk>) DO UPDATE SET col=excluded.col`
  (see `UpsertVariable`, `SaveGraph`, `SaveFileHash`).
- Variable metadata is **project-scoped**: use `project_variables` /
  `project_var_history` and include `project_root` in every query and
  conflict key. Never use the legacy global `variables` / `var_history`
  tables for new writes; they exist only for one-time migration.
- Multi-statement writes run in a transaction: `tx, _ := d.conn.Begin();
  defer tx.Rollback()` then `tx.Commit()` at the end
  (see `CreateSnapshot`, `RenameVariable`, `DeleteSnapshot`).
- `QueryRow(...).Scan(...)`; treat `sql.ErrNoRows` as an empty/default
  result, not an error (see `LoadGraph`).
- Always `defer rows.Close()` after `Query`; tolerate per-row scan errors
  by skipping the row rather than aborting the batch where appropriate
  (see `HiddenSet`, `AllHistories`).

---

## Migrations

- No migration framework/version table. `migrate()` runs one idempotent
  batch of `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` on
  every `Open`.
- To add a table or index, append its `CREATE ... IF NOT EXISTS` statement
  to the `migrate()` string. Do not drop or rewrite existing tables.
- One-time data migrations use `metadata_migrations` and must be safe to
  rerun. Legacy global variable metadata is assigned only to its original
  configured project — never copy it to a newly selected project.
- Adding a column to an existing table is not yet handled by this pattern;
  if needed, add an explicit guarded `ALTER TABLE` — keep it idempotent.

---

## Naming Conventions

- Tables and columns: `snake_case` (`var_history`, `project_root`,
  `updated_at`, `file_count`).
- Indexes: `idx_<table>_<column>` (`idx_var_history_current`).
- Timestamps: stored as **RFC3339 strings**
  (`time.Now().Format(time.RFC3339)`), column type `TEXT`, not integers.
- Booleans: `INTEGER NOT NULL DEFAULT 0` with a `boolToInt` helper.
- File contents in snapshots: `BLOB`.

---

## Common Mistakes

- Forgetting the `if d == nil` guard — the app runs with a nil DB and will
  panic instead of degrading gracefully.
- Forgetting to lock `d.mu`, or holding the lock across a callback into
  other subsystems (keep locked sections short and DB-only).
- Returning `sql.ErrNoRows` to the caller instead of a sensible default.
- Concatenating values into SQL instead of using `?` placeholders.
- Assuming more than one open connection (`SetMaxOpenConns(1)` is
  intentional — do not raise it without revisiting the locking model).

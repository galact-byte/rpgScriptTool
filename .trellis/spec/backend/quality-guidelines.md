# Quality Guidelines

> Code quality standards for the Go backend.

---

## Overview

Standard Go tooling and conventions apply. Keep the service layer thin,
keep shared mutable state behind a mutex, and cover parsing / scanning /
rewrite logic with tests using fixtures.

Build / test commands:
- `go build ./internal/... .` — compile backend + main. **Do NOT use
  `go build ./...`**: the Wails scaffold package `build/ios` reports
  `function main is undeclared` (expected, not our code).
- `go test ./internal/...` — run all tests.
- `go vet ./internal/... .` — static checks (must exit 0).
- Dependency fetch needs a China mirror:
  `go env -w GOPROXY=https://goproxy.cn,direct` (official proxy.golang.org
  EOFs in this environment).
- `go test -race` is unavailable: the race detector needs cgo, but this
  project uses the pure-Go modernc sqlite with no C toolchain. Verify
  concurrency correctness with invariant assertions instead.
- App build/run: `task build` / `task dev` (Wails v3 via Taskfile;
  `GOOS` selects the platform Taskfile).

---

## Required Patterns

- **Thin services.** `internal/service/*` methods validate inputs, delegate
  to `appstate`/`storedb`/`parse`/`index`, and return a `model` DTO. No
  business logic or persistence inline in a service beyond orchestration.
- **Guard external state early** (project open? DB present? valid ID?) and
  return a clear error before doing work.
- **Protect shared state with a mutex.** `App`, `config.Manager`,
  `index.Store`, `storedb.DB`, `scan.Engine`, `watch.Watcher` all guard
  their fields with `sync.Mutex`/`sync.RWMutex`. New shared state must do
  the same; return copies of slices/maps, not internal references (see
  `config.Manager.Get`).
- **Doc comments in Chinese** starting with the identifier name on every
  exported type/func.
- **Platform-specific code** behind build tags with a real + stub pair.
- **Deterministic DTOs for the frontend**: initialize empty slices to
  `[]T{}` (not nil) where the frontend expects an array (see
  `EventService.LoadGraph` normalizing `Nodes`/`Edges`/`Groups`).

---

## Forbidden Patterns

- Custom error types or `panic` for control flow (return `error`).
- A logging framework or leftover `fmt.Println` debug output (see
  `logging-guidelines.md`).
- Business logic in `main.go` — it only wires and starts the app.
- Services holding their own state instead of sharing `*appstate.App`.
- String-concatenated SQL, unlocked `d.conn` access, or dropping the
  `if d == nil` guard in `storedb` (see `database-guidelines.md`).
- Raising `SetMaxOpenConns` above 1 without redesigning the locking model.

---

## Testing Requirements

- Tests live in `*_test.go` beside the code. Use the external `<pkg>_test`
  package for black-box tests (`scan_test`, `index_test`, `parse_test`);
  white-box tests may reuse the package name (`eventview`, `rewrite`).
- Fixtures live under `testdata/sample_project/` and are located relative to
  the test file via `runtime.Caller(0)` in a `t.Helper()` helper (see
  `internal/scan/pipeline_test.go`).
- Report failures with `t.Fatal` / `t.Fatalf`; include actual vs expected
  counts in the message.
- For async work, use a buffered channel + `select` with a
  `time.After(...)` timeout guard rather than sleeps.
- New parsing, scanning, rewrite, and rendering behavior should ship with a
  test exercising it against a fixture (Red → Green → Refactor).

---

## Code Review Checklist

- [ ] `go build ./...`, `go vet ./...`, and `go test ./...` pass.
- [ ] New frontend API is a thin method on the right `*_service.go` and
      registered in `main.go` if it's a new service.
- [ ] Shared mutable state is mutex-guarded; no internal slice/map leaks.
- [ ] Errors are Chinese, user-actionable, wrapped with `%w` where useful;
      no partial structs returned on error paths.
- [ ] Watcher re-armed on every early-return after `StopWatch`.
- [ ] `storedb` changes keep nil-guards, `?` placeholders, mutex locking,
      and idempotent `IF NOT EXISTS` migrations.
- [ ] Exported identifiers have Chinese doc comments; new behavior has a
      fixture-backed test.
- [ ] No debug prints or new logging mechanism introduced.

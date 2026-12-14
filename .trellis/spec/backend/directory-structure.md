# Directory Structure

> How backend (Go) code is organized in this project.

---

## Overview

This is a **Wails v3 desktop application**. The Go backend lives under
`internal/`, the entrypoint is `main.go`, and the frontend (separate build)
is embedded via `//go:embed all:frontend/dist`. The backend exposes
functionality to the frontend as **Wails Service bindings** — one service
struct per domain, registered in `main.go`.

Business logic never lives in `main.go`. `main.go` only wires config →
appstate → services and starts the Wails application.

---

## Directory Layout

```
main.go                     # Entry: register events, construct services, start Wails app
internal/
├── appstate/   app.go       # Shared *App: Config, Store, DB, Scanner, Watcher, Project, Wails
├── service/                 # Wails-exposed API layer (thin, one struct per domain)
│   ├── app_service.go        #   project + config APIs, native dialogs
│   ├── scan_service.go       #   full/incremental scan + watch control
│   ├── index_service.go      #   variable index queries
│   ├── event_service.go      #   event detail / edit / graph canvas
│   └── clipboard_service.go   #   OLE clipboard capture / inject
├── model/                   # DTOs + domain structs (JSON-tagged), config defaults, events
├── config/     config.go    # config.json read/write manager
├── storedb/    db.go        # SQLite persistence (variables, history, snapshots, graphs, hashes)
├── index/      store.go     # In-memory variable index / traces
├── parse/                   # RPG Maker file parsing (Map JSON, MapInfos, JS, hypmod, regex)
├── scan/       pipeline.go  # Scan engine (walks project, feeds the index)
├── watch/      watcher.go   # fsnotify-based file watcher
├── eventview/               # Render event command lists to readable plain text / XML
├── rewrite/    rename.go    # Variable rename / content replacement
├── hash/       hash.go      # File MD5 hashing
├── project/    project.go   # Project root validation
└── clipboard/               # Clipboard: ole_windows.go / ole_stub.go (build-tagged)
testdata/sample_project/     # Fixture project used by tests
```

---

## Module Organization

- **Add a new frontend-callable API** → add a method to the matching
  `internal/service/*_service.go` struct. Keep it thin: validate inputs,
  delegate to `appstate`/`storedb`/`parse`/`index`, map to a `model` DTO.
  If a new domain is needed, create `internal/service/<domain>_service.go`
  with a `NewXxxService(app *appstate.App)` constructor and register it in
  `main.go`'s `Services` slice.
- **Shared runtime state** lives on `*appstate.App` (guarded by its own
  mutex). Services hold only `app *appstate.App`, never their own state.
- **New persistence** → add a table to `storedb.migrate()` and methods on
  `*DB`. **New parsing** → add to `internal/parse`. **New DTO** → add to
  `internal/model`.
- **Platform-specific code** uses build tags (`//go:build windows` /
  `//go:build !windows`) with a real implementation + a stub, as in
  `internal/clipboard/ole_windows.go` and `ole_stub.go`.

---

## Naming Conventions

- Package names: lowercase, single word, matching the directory
  (`service`, `storedb`, `eventview`).
- Files: lowercase, grouped by domain/concern
  (`app_service.go`, `ole_windows.go`, `pipeline.go`).
- Constructors: `New` (single type per package, e.g. `config.New`) or
  `NewXxx` (`NewEventService`).
- Exported identifiers carry a **doc comment starting with the identifier
  name, written in Chinese** (e.g. `// EventService 事件管理 API。`).
- Tests: `*_test.go` beside the code. External test packages use the
  `<pkg>_test` name (`scan_test`, `index_test`, `parse_test`); white-box
  tests reuse the package name (`eventview`, `rewrite`).

---

## Examples

- Thin service delegating with a project-nil guard:
  `internal/service/event_service.go` (`GetEventDetail`, `SaveGraph`).
- Shared state container: `internal/appstate/app.go` (`App`, `New`).
- Build-tagged platform split: `internal/clipboard/ole_windows.go` vs
  `internal/clipboard/ole_stub.go`.

# Logging Guidelines

> How status and diagnostics are reported in this project.

---

## Overview

This is a **Wails desktop app**, not a server, so it has **no structured
logging library and no log files**. There are only two channels for
reporting anything:

1. **Fatal startup failure** → the standard library `log` package. The only
   call in the codebase is `log.Fatal(err)` in `main.go` when the Wails app
   fails to run.
2. **User-facing progress / state changes** → **Wails events**, emitted via
   `app.Emit(...)` and consumed by the frontend.

Do not reach for a logging framework (zap/logrus/slog) — it would not match
the codebase and there is nowhere for its output to go in a packaged GUI.

---

## Log Levels

There is no leveled logger. The equivalent decisions are:

- **Fatal (unrecoverable at startup)** → `log.Fatal(err)` in `main.go`
  only. Everywhere else, return an `error` instead of exiting.
- **Info / progress (user should see it)** → emit a Wails event, not a log
  line.
- **Debug** → not used in committed code. Remove ad-hoc `fmt.Println` /
  `log.Print` debugging before committing.

---

## Reporting via Wails Events

Long-running / background work reports through registered events. Events are
declared in `main.go`'s `init()` with `application.RegisterEvent[...]` and
emitted through `appstate`'s `Emit` helper:

```go
_ = s.app.Scanner.IncrementalScan(info, cfg.JSExclude, []string{path},
    func(ev model.ScanProgressEvent) { s.app.Emit("scan:progress", ev) },
    func(ev model.ScanDoneEvent) {
        s.app.Emit("scan:done", ev)
        s.app.Emit("index:updated", map[string]interface{}{"eventUpdated": id})
    },
)
```

Current event names: `scan:progress`, `scan:done`, `index:updated`. Reuse
these where they fit; register a new typed event in `main.go` before
emitting a new name.

---

## What to Report

- Scan start / progress / completion and index changes → Wails events, with
  a typed payload struct in `internal/model` (`ScanProgressEvent`,
  `ScanDoneEvent`).
- Recoverable failures → returned `error` (see `error-handling.md`), which
  the frontend renders; do not also log them.

---

## What NOT to Log

- Do not leave `fmt.Println` / `log.Print` debug output in committed code.
- Do not log absolute user file-system paths, project contents, or clipboard
  payloads as diagnostics.
- Do not add a second logging mechanism alongside Wails events; keep one
  reporting path per concern.

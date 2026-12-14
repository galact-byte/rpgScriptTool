# Error Handling

> How errors are handled in the Go backend.

---

## Overview

The backend uses **idiomatic Go error values** — functions that can fail
return `(T, error)` and callers check `err` immediately. There are **no
custom error types** and no panics in normal flow (`main.go`'s
`log.Fatal(err)` on startup is the only fatal path).

Error messages are **user-facing and written in Chinese**, because they
propagate through Wails service bindings straight to the frontend and are
shown to the user (e.g. `尚未打开项目`, `地图已无空闲格子`).

---

## Error Types

- Construct errors with `fmt.Errorf`. Use `errors.New` only for a trivial
  static string (the codebase overwhelmingly uses `fmt.Errorf`).
- Wrap underlying errors with `%w` when the cause adds value:
  `fmt.Errorf("快照失败: %w", err)`, `fmt.Errorf("无法访问项目目录: %w", err)`.
- Use `%v` for OS/FFI errors where unwrapping isn't needed
  (see `internal/clipboard/ole_windows.go`).
- Sentinel-style messages for predictable states:
  `fmt.Errorf("尚未打开项目")`, `fmt.Errorf("数据库不可用")`,
  `fmt.Errorf("无效地图 ID")`.

---

## Error Handling Patterns

- **Guard clauses first.** Service methods that need a project check it up
  front and return early:
  ```go
  info := s.app.GetProject()
  if info == nil {
      return model.EventDetail{}, fmt.Errorf("尚未打开项目")
  }
  ```
- **Nil-receiver guards** in `storedb`: `if d == nil { return ... }` so a
  missing DB degrades instead of panicking.
- **Return the zero value + error**, never a partially-filled struct on the
  error path (`return model.MapLayout{}, err`).
- **Restore state on failure.** When a write is wrapped by pausing the file
  watcher, every early return re-arms it before returning:
  ```go
  was := s.app.IsWatching()
  s.app.StopWatch()
  if err := fm.Save(); err != nil {
      if was { _ = s.app.StartWatch() }
      return ..., err
  }
  if was { _ = s.app.StartWatch() }
  ```
- **Deliberately ignored errors** use the blank identifier `_ =` with the
  reason implied by context (re-arming a watcher, best-effort emits,
  fallback lookups). Only ignore an error when failure is genuinely safe.
- **Transactions** roll back on any error via `defer tx.Rollback()`; commit
  only on the success path.

---

## API Error Responses

- Services return the error as the second value of the binding; Wails
  surfaces it to the frontend as a rejected call. There is **no HTTP error
  envelope / status-code scheme** — the string message is the contract.
- Because messages reach end users, keep them short, Chinese, and
  actionable (say what to do: `请选择空闲格子`), not stack traces.
- Progress and non-fatal status flow through Wails **events**
  (`scan:progress`, `scan:done`, `index:updated`) rather than error returns.

---

## Common Mistakes

- Returning a raw wrapped English/technical error where a user will read it
  — prefer a clear Chinese message, wrap the cause with `%w` for context.
- Forgetting to re-arm the watcher (`StartWatch`) on an early error return
  after `StopWatch`.
- Dropping an error with `_ =` where failure is *not* actually safe.
- Building a partial result struct before an error check and returning it on
  the error path — return the zero value instead.
- Introducing a custom error type or `panic` for control flow; it does not
  match the codebase.

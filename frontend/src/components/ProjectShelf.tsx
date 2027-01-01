import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, FolderOpen, FolderPlus, Pencil, RotateCcw, Sparkles, Star, Trash2, X } from "lucide-react";
import { AppService } from "../../bindings/rpgScriptTool/internal/service";
import { useToast } from "./ui/Toast";
import { cn } from "@/lib/utils";

type Book = { path: string; name: string; pinned?: boolean; removed?: boolean };
const key = "star.projects.v1";
const book = (path: string): Book => ({
  path,
  name: path.split(/[\\/]/).filter(Boolean).pop() || path,
});

function readBooks(): Book[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(data)
      ? data.filter((b) => typeof b?.path === "string" && typeof b.name === "string")
      : [];
  } catch {
    return [];
  }
}

export function ProjectShelf({
  path,
  change,
  compact = false,
}: {
  path: string;
  change: (path: string) => void;
  compact?: boolean;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [books, setBooks] = useState(readBooks);
  const [editing, edit] = useState("");
  const [name, rename] = useState("");
  const [removing, remove] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");

  useEffect(() => {
    if (path) {
      setBooks((old) =>
        [old.find((b) => b.path === path) || book(path), ...old.filter((b) => b.path !== path)].map(
          (b) => (b.path === path ? { ...b, removed: false } : b)
        )
      );
    }
  }, [path]);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(books));
    } catch {
      toast.push("无法保存工程列表", "err");
    }
  }, [books, toast]);

  const active = books
    .filter((b) => !b.removed)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const removed = books.filter((b) => b.removed);

  function patch(b: Book, fields: Partial<Book>) {
    setBooks((old) => old.map((item) => (item.path === b.path ? { ...item, ...fields } : item)));
    fail("");
    edit("");
    remove("");
  }

  async function open(target?: string, discard?: Book) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      const selected = target || (await AppService.SelectProjectDir());
      if (!selected) return;
      if (selected !== path) {
        const next = await AppService.OpenProject(selected);
        if (!next.projectPath) throw Error("工程未打开");
        if (discard) patch(discard, { removed: true });
        change(next.projectPath);
      }
      dialog.current?.close();
    } catch (e) {
      fail(String(e));
    } finally {
      setBusy(false);
    }
  }

  const currentName = active.find((b) => b.path === path)?.name || "选择工程";

  return (
    <>
      <button
        type="button"
        className={cn(
          "book-name group flex w-full items-center gap-2.5 rounded-xl border border-border bg-card/90 px-2.5 py-2 text-left transition-all hover:border-[var(--border-strong)] hover:bg-[var(--card-elevated)]",
          compact && "justify-center px-2"
        )}
        title={path || "打开工程库"}
        onClick={() => {
          edit("");
          remove("");
          fail("");
          dialog.current?.showModal();
        }}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 via-amber-500 to-orange-600 text-[#0b0d12] shadow-[0_2px_10px_rgba(245,165,36,0.38)]">
          <Sparkles className="h-4 w-4 stroke-[2.4]" />
        </div>
        {!compact && (
          <>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold leading-tight text-foreground">
                {currentName}
              </div>
              <div className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
                {path ? "星笺工坊 · 切换工程" : "尚未载入工程"}
              </div>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:text-foreground" />
          </>
        )}
      </button>

      <dialog
        ref={dialog}
        className="studio-dialog"
        aria-label="工程库"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header className="flex items-center gap-3 border-b border-border bg-[var(--card-elevated)] px-5 py-3.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <FolderOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-foreground">工程库</h2>
            <p className="text-xs text-muted-foreground">管理与快速切换 RPG Maker 工程目录</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => open()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover disabled:opacity-50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            添加工程
          </button>
          <button
            type="button"
            aria-label="关闭"
            disabled={busy}
            onClick={() => dialog.current?.close()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <fieldset disabled={busy} className="max-h-[65vh] overflow-auto p-4">
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-fg"
            >
              {error}
            </div>
          )}

          {active.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-10 text-center">
              <FolderOpen className="mb-2 h-8 w-8 text-muted-foreground/60" />
              <p className="text-sm font-medium text-foreground">还没有保存的工程</p>
              <p className="mt-1 text-xs text-muted-foreground">
                点击右上角「添加工程」选择包含 data/MapInfos.json 的目录
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {active.map((b) => {
                const isCurrent = b.path === path;
                return (
                  <div
                    key={b.path}
                    className={cn(
                      "rounded-xl border p-3 transition-all",
                      isCurrent
                        ? "border-primary/45 bg-primary/8"
                        : "border-border bg-[var(--bg-subtle)]/60 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                    )}
                  >
                    {editing === b.path ? (
                      <form
                        className="flex items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = name.trim();
                          if (trimmed) patch(b, { name: trimmed });
                        }}
                      >
                        <input
                          autoFocus
                          value={name}
                          onChange={(e) => rename(e.target.value)}
                          className="h-8 flex-1 rounded-lg border border-input bg-card px-2.5 text-sm text-foreground outline-none focus:border-primary"
                          placeholder="输入工程显示名称"
                        />
                        <button
                          type="submit"
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground"
                        >
                          <Check className="h-3.5 w-3.5" />
                          保存
                        </button>
                        <button
                          type="button"
                          onClick={() => edit("")}
                          className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          取消
                        </button>
                      </form>
                    ) : removing === b.path ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-foreground">
                          从列表移除 <strong>{b.name}</strong>？（不会删除硬盘文件）
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (isCurrent) {
                                const fallback = active.find((x) => x.path !== b.path);
                                if (fallback) {
                                  void open(fallback.path, b);
                                } else {
                                  patch(b, { removed: true });
                                }
                              } else {
                                patch(b, { removed: true });
                              }
                            }}
                            className="rounded-lg bg-destructive px-2.5 py-1.5 font-medium text-destructive-foreground"
                          >
                            确认移除
                          </button>
                          <button
                            type="button"
                            onClick={() => remove("")}
                            className="rounded-lg border border-border px-2.5 py-1.5 text-muted-foreground hover:text-foreground"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => open(b.path)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {b.name}
                            </span>
                            {isCurrent && (
                              <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                当前打开
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                            {b.path}
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title={b.pinned ? "取消置顶" : "置顶"}
                            onClick={() => patch(b, { pinned: !b.pinned })}
                            className={cn(
                              "flex h-7 w-7 items-center justify-center rounded-lg transition",
                              b.pinned
                                ? "bg-amber-500/15 text-amber-400"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground"
                            )}
                          >
                            <Star className={cn("h-3.5 w-3.5", b.pinned && "fill-current")} />
                          </button>
                          <button
                            type="button"
                            title="重命名显示"
                            onClick={() => {
                              edit(b.path);
                              rename(b.name);
                              remove("");
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!isCurrent && (
                            <button
                              type="button"
                              title="从列表移除"
                              onClick={() => {
                                remove(b.path);
                                edit("");
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-danger-bg hover:text-danger-fg"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {removed.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <div className="mb-2 text-[11px] font-medium text-muted-foreground">已移除记录</div>
              <div className="space-y-1.5">
                {removed.map((b) => (
                  <div
                    key={b.path}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-[var(--bg-subtle)]/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-muted-foreground">{b.name}</div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground/70">
                        {b.path}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => patch(b, { removed: false })}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢复
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </fieldset>
      </dialog>
    </>
  );
}

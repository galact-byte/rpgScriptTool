import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, FolderPlus, Pencil, Star, Trash2, X } from "lucide-react";
import { AppService } from "../../bindings/rpgScriptTool/internal/service";
import { useToast } from "./ui/Toast";

type Book = { path: string; name: string; pinned?: boolean; removed?: boolean };
const key = "star.projects.v1";
const book = (path: string): Book => ({ path, name: path.split(/[\\/]/).filter(Boolean).pop() || path });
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

export function ProjectShelf({ path, change }: { path: string; change: (path: string) => void }) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [books, setBooks] = useState(readBooks);
  const [editing, edit] = useState("");
  const [name, rename] = useState("");
  const [removing, remove] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    if (path)
      setBooks((old) =>
        [old.find((b) => b.path === path) || book(path), ...old.filter((b) => b.path !== path)].map(
          (b) => (b.path === path ? { ...b, removed: false } : b),
        ),
      );
  }, [path]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(books));
    } catch {
      toast.push("无法保存工程列表", "err");
    }
  }, [books, toast]);
  const active = books.filter((b) => !b.removed).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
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
  return (
    <>
      <button
        className="book-name"
        title={path}
        onClick={() => {
          edit("");
          remove("");
          fail("");
          dialog.current?.showModal();
        }}
      >
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
          </svg>
        </span>
        <span>{active.find((b) => b.path === path)?.name || "工程库"}</span>
        <ChevronDown size={14} className="text-muted-foreground" />
      </button>
      <dialog
        ref={dialog}
        className="star-dialog"
        aria-label="工程库"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header>
          <h2>工程库</h2>
          <button type="button" className="book-primary" disabled={busy} onClick={() => open()}>
            <FolderPlus size={15} />
            添加工程
          </button>
          <button type="button" aria-label="关闭" disabled={busy} onClick={() => dialog.current?.close()}>
            <X size={17} />
          </button>
        </header>
        <div className="dialog-body">
        <fieldset disabled={busy}>
          {active.map((b) => (
            <div className="book-line" key={b.path}>
              {editing === b.path ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = name.trim();
                    if (!value || active.some((x) => x.path !== b.path && x.name === value))
                      return fail("请输入非空且不重复的工程名称");
                    patch(b, { name: value });
                  }}
                >
                  <input
                    aria-label="工程名称"
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                    ref={(el) => {
                      if (el && document.activeElement !== el) {
                        el.focus();
                        el.select();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        edit("");
                        fail("");
                      }
                    }}
                  />
                  <button title="确认">
                    <Check size={17} />
                  </button>
                  <button
                    type="button"
                    title="取消"
                    onClick={() => {
                      edit("");
                      fail("");
                    }}
                  >
                    <X size={17} />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    className="book-info"
                    aria-current={b.path === path}
                    onClick={() => open(b.path)}
                  >
                    <strong>{b.name}</strong>
                    <small>{b.path}</small>
                  </button>
                  <button
                    title="置顶"
                    aria-pressed={!!b.pinned}
                    onClick={() => patch(b, { pinned: !b.pinned })}
                  >
                    <Star size={17} fill={b.pinned ? "#e6b22e" : "none"} />
                  </button>
                  <button
                    title="重命名"
                    onClick={() => {
                      edit(b.path);
                      rename(b.name);
                      remove("");
                      fail("");
                    }}
                  >
                    <Pencil size={17} />
                  </button>
                  <button
                    title={active.length === 1 ? "至少保留一个工程" : "移除"}
                    disabled={active.length === 1}
                    onClick={() => {
                      remove(b.path);
                      edit("");
                      fail("");
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </>
              )}
              {removing === b.path && (
                <div className="book-remove">
                  仅移出工程库，保留游戏文件。<button onClick={() => remove("")}>取消</button>
                  <button
                    onClick={() =>
                      b.path === path
                        ? open(active.find((x) => x.path !== path)?.path, b)
                        : patch(b, { removed: true })
                    }
                  >
                    确认移除
                  </button>
                </div>
              )}
            </div>
          ))}
          {removed.length > 0 && (
            <details>
              <summary>已移除（{removed.length}）</summary>
              {removed.map((b) => (
                <button key={b.path} title={b.path} onClick={() => patch(b, { removed: false })}>
                  恢复 {b.name}
                </button>
              ))}
            </details>
          )}
        </fieldset>
        {error && <p className="px-3 py-2 text-xs" role="alert">{error}</p>}
        </div>
      </dialog>
    </>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Code,
  Copy,
  FileCode2,
  FileText,
  GitBranch,
  Layers,
  MapPinned,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Workflow,
  X,
} from "lucide-react";
import type { EventDetail, MapEventTile, NamedID } from "../../../bindings/rpgScriptTool/internal/model/models";
import { ClipboardService, EventService } from "../../../bindings/rpgScriptTool/internal/service";
import { cmdPreview } from "./commandPreview";
import { cmdLabel } from "./commandCatalog";
import { parameter } from "./HypParameter";
import { useWorkspaceValue } from "../../hooks/useWorkspaceValue";
import { draftFrame, hasDraft, rememberPreview } from "./useEventDraft";
import { useToast } from "../ui/Toast";
import { cn } from "@/lib/utils";

type Props = {
  root: string;
  maps: NamedID[];
  map: number;
  events: MapEventTile[];
  recent?: number;
  select: (map: number, event?: number) => void;
  edit: (detail: EventDetail, page: number, line: number, direct: boolean) => void;
  canvas: () => void;
  version: number;
  editing: boolean;
};

function codeAccent(code: number, isTe: boolean) {
  if (isTe || code === 108 || code === 408) {
    return {
      badge: "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
      bar: "bg-emerald-500",
      Icon: FileText,
    };
  }
  if (code === 111 || code === 411 || code === 412) {
    return {
      badge: "border-fuchsia-500/30 bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300",
      bar: "bg-fuchsia-500",
      Icon: GitBranch,
    };
  }
  if (code === 355 || code === 655) {
    return {
      badge: "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300",
      bar: "bg-amber-500",
      Icon: Code,
    };
  }
  return {
    badge: "border-sky-500/30 bg-sky-500/12 text-sky-700 dark:text-sky-300",
    bar: "bg-sky-500",
    Icon: MessageSquare,
  };
}

export function EventBook({
  root,
  maps,
  map,
  events,
  recent,
  select,
  edit,
  canvas,
  version,
  editing,
}: Props) {
  const toast = useToast();
  const event = events.find((e) => e.eventId === recent) ?? events[0];
  const id = event?.eventId;
  const picker = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState("");
  const [sideFilter, setSideFilter] = useState("");
  const [query, search] = useState("");
  const [raw, setRaw] = useWorkspaceValue<boolean>(root, "raw", false);
  const [page, setPage] = useState(0);
  const [line, setLine] = useState(0);
  const [disk, setDisk] = useState<EventDetail>();
  const [error, setError] = useState("");
  const [retry, refresh] = useState(0);

  const mapName = maps.find((m) => m.id === map)?.name || `地图 #${map}`;

  useEffect(() => {
    search("");
  }, [map, id]);

  useEffect(() => {
    if (editing) return;
    setDisk(undefined);
    setError("");
    if (!id) return;
    let live = true;
    EventService.GetEventDetail(map, id)
      .then((d) => {
        if (!live) return;
        const last = draftFrame(root, d);
        setDisk(d);
        setPage(last.page);
        setLine(last.line);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [map, id, root, version, retry, editing]);

  const detail = disk?.mapId === map && disk.eventId === id ? draftFrame(root, disk).value : undefined;
  const commands = detail?.pages?.[page]?.list ?? [];
  const rows = commands.flatMap((c, i) => {
    if (!c.code) return [];
    const item = parameter(c);
    const isTe = !!item?.te;
    const label = isTe ? "TE 判断" : cmdLabel(c.code);
    const source = [355, 655, 108, 408, 401, 405].includes(c.code)
      ? String(c.parameters?.[0] ?? "")
      : JSON.stringify(c.parameters);
    const readable = item?.label ?? cmdPreview(c, maps, [], null, null);
    if (!`${label} ${readable} ${source}`.toLowerCase().includes(query.trim().toLowerCase())) {
      return [];
    }
    const emptyParams = !c.parameters || c.parameters.length === 0;
    return [{ i, c, isTe, label, source, text: raw ? source : readable || (emptyParams ? "" : source) }];
  });

  const current = rows.find((r) => r.i === line) ?? rows[0];

  useEffect(() => {
    if (!disk || editing) return;
    document
      .querySelector("[data-preview-line][aria-current=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [disk, editing, page]);

  const match = (s: string) => s.toLowerCase().includes(filter.trim().toLowerCase());
  const mapList = maps.filter((m) => match(`${m.id} ${m.name}`));
  const eventList = events.filter((e) => match(`${e.eventId} ${e.name}`));
  const sideEvents = events.filter((e) =>
    `${e.eventId} ${e.name}`.toLowerCase().includes(sideFilter.trim().toLowerCase())
  );

  function pick(m: number, e?: number) {
    picker.current?.close();
    select(m, e);
  }

  function openPicker() {
    setFilter("");
    picker.current?.showModal();
    picker.current?.querySelector("input")?.focus();
  }

  async function copyLine(text: string) {
    try {
      await ClipboardService.CopyText(text);
      toast.push("已复制指令原文", "ok");
    } catch (e) {
      toast.push(String(e), "err");
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Left Map & Event Explorer Pane */}
      <aside className="flex w-[268px] shrink-0 flex-col border-r border-border bg-[var(--bg-subtle)]/70">
        <div className="border-b border-border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              当前地图
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {maps.length} 张地图
            </span>
          </div>
          <button
            type="button"
            onClick={openPicker}
            aria-label="选择地图或事件"
            title="切换地图或事件"
            className="flex w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm font-semibold text-foreground shadow-xs transition hover:border-primary/50"
          >
            <MapPinned className="h-4 w-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate">{mapName}</span>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              #{map}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>

          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={sideFilter}
              onChange={(e) => setSideFilter(e.target.value)}
              placeholder="筛选本图事件..."
              className="h-8 w-full rounded-lg border border-input bg-card pl-8 pr-2.5 text-xs text-foreground outline-none transition placeholder:text-muted-foreground/75 focus:border-primary focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div className="flex items-center justify-between px-3.5 py-2 text-[11px] text-muted-foreground">
          <span>地图事件列表</span>
          <span className="font-mono tabular-nums">{sideEvents.length}</span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {sideEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              {events.length === 0 ? "当前地图没有事件" : "没有匹配的事件"}
            </div>
          ) : (
            <div className="space-y-1">
              {sideEvents.map((ev) => {
                const active = ev.eventId === id;
                const drafted = hasDraft(root, map, ev.eventId);
                return (
                  <button
                    key={ev.eventId}
                    type="button"
                    onClick={() => select(map, ev.eventId)}
                    className={cn(
                      "group flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all",
                      active
                        ? "border-primary/45 bg-primary/12 text-foreground shadow-xs"
                        : "border-transparent text-muted-foreground hover:bg-card/80 hover:text-foreground"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground group-hover:text-foreground"
                      )}
                    >
                      {String(ev.eventId).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium leading-tight">
                        {ev.name || `事件 #${ev.eventId}`}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                        <span>
                          ({ev.x}, {ev.y})
                        </span>
                        {drafted && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.2 font-sans text-[10px] font-medium text-amber-500">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            已暂存
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Script Stage */}
      <main className="studio-ambient flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
        {/* Stage Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/65 px-5 py-3 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={openPicker}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <MapPinned className="h-3.5 w-3.5 text-primary" />
              <span className="truncate">{mapName}</span>
            </button>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground">
                {detail?.name || event?.name || "未选择事件"}
              </h1>
              {id && (
                <span className="rounded-md border border-border bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  EV#{id}
                </span>
              )}
              {id && hasDraft(root, map, id) && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                  <Sparkles className="h-3 w-3" />
                  草稿已暂存
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={canvas}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:border-[var(--border-strong)] hover:bg-muted"
            >
              <Workflow className="h-3.5 w-3.5 text-primary" />
              事件画布
            </button>
            <button
              type="button"
              disabled={!detail}
              onClick={() => disk && edit(disk, page, current?.i ?? 0, false)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-[0_2px_12px_rgba(245,165,36,0.35)] transition hover:bg-primary-hover disabled:opacity-45"
            >
              <Pencil className="h-3.5 w-3.5" />
              编辑事件
            </button>
          </div>
        </header>

        {/* Sub-toolbar: Pages + Search + Readable/Raw Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-[var(--bg-subtle)]/55 px-5 py-2.5">
          <div className="flex items-center gap-2">
            {(detail?.pages?.length ?? 0) > 1 ? (
              <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5">
                {detail!.pages!.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={page === i}
                    onClick={() => {
                      setPage(i);
                      setLine(0);
                      search("");
                      if (disk) rememberPreview(root, disk, i, 0);
                    }}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition",
                      page === i
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    第 {i + 1} 页
                  </button>
                ))}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Layers className="h-3.5 w-3.5" />
                第 1 页
              </span>
            )}

            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="在事件指令中查找..."
                className="h-8 w-full rounded-lg border border-input bg-card pl-8 pr-2.5 text-xs text-foreground outline-none transition placeholder:text-muted-foreground/75 focus:border-primary focus:ring-2 focus:ring-ring"
              />
            </div>

            <span className="rounded-md bg-muted px-2 py-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              {rows.length} 条指令
            </span>
          </div>

          <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
            {(["易读", "原文"] as const).map((label, idx) => {
              const active = raw === !!idx;
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRaw(!!idx)}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-medium transition",
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Command Stream */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" key={`${map}:${id}:${page}`}>
          {error ? (
            <div
              role="alert"
              className="flex items-center justify-between rounded-2xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-fg"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => refresh((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                重新读取
              </button>
            </div>
          ) : !event ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border text-center">
              <MapPinned className="mb-3 h-9 w-9 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">当前地图没有事件</p>
              <p className="mt-1 text-xs text-muted-foreground">
                切换其他地图，或在「事件画布」中创建新事件
              </p>
              <button
                type="button"
                onClick={openPicker}
                className="mt-4 rounded-lg border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                切换地图
              </button>
            </div>
          ) : !detail ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-11 animate-pulse rounded-xl border border-border bg-card/60"
                />
              ))}
            </div>
          ) : !rows.length ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-border text-center">
              <FileCode2 className="mb-2.5 h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">
                {query ? "本页没有匹配的指令。" : "本页还没有事件指令。"}
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
              {rows.map(({ i, c, isTe, label, text }) => {
                const selected = current?.i === i;
                const accent = codeAccent(c.code, isTe);
                const Icon = accent.Icon;
                const indentPx = Math.min(6, c.indent || 0) * 18;
                return (
                  <div
                    key={i}
                    data-preview-line={i}
                    aria-current={selected}
                    className={cn(
                      "group relative flex items-center border-b border-border/60 last:border-b-0 transition-colors",
                      selected
                        ? "bg-primary/10"
                        : "hover:bg-[var(--bg-subtle)]/75"
                    )}
                  >
                    {selected && (
                      <span className={cn("absolute bottom-0 left-0 top-0 w-[3px]", accent.bar)} />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLine(i);
                        if (disk) rememberPreview(root, disk, page, i);
                      }}
                      onDoubleClick={() => disk && edit(disk, page, i, c.code !== 505)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && disk) edit(disk, page, i, c.code !== 505);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left outline-none"
                    >
                      <span className="w-7 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground/70">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                        style={{ paddingLeft: indentPx }}
                      >
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium",
                            accent.badge
                          )}
                        >
                          <Icon className="h-3 w-3" />
                          {label}
                        </span>
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate text-[13px]",
                            raw ? "font-mono text-xs text-foreground/90" : "font-medium text-foreground"
                          )}
                        >
                          {text}
                        </span>
                      </div>
                    </button>

                    <div className="pr-3">
                      <button
                        type="button"
                        onClick={() => disk && edit(disk, page, i, c.code !== 505)}
                        className={cn(
                          "rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:border-primary/50 hover:text-primary",
                          selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        )}
                      >
                        编辑
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Event-referenced variables pill bar if available */}
          {detail?.variables && detail.variables.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/70 px-4 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                本事件涉及变量
              </span>
              {detail.variables.map((v) => (
                <span
                  key={v}
                  className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-medium text-primary"
                >
                  {v}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Pinned Raw Code Inspector Footer */}
        {current && (
          <footer className="flex shrink-0 items-center gap-3 border-t border-border bg-[var(--code-bg)] px-5 py-2.5 text-xs">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
              <Code className="h-3 w-3" />
              L{current.i + 1}
            </span>
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--code-fg)]">
              {current.source}
            </code>
            <button
              type="button"
              onClick={() => copyLine(current.source)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground transition hover:text-foreground"
            >
              <Copy className="h-3 w-3" />
              复制
            </button>
            <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
              双击或 Enter 编辑
            </span>
          </footer>
        )}
      </main>

      {/* Quick Map & Event Picker Dialog */}
      <dialog ref={picker} className="studio-dialog" aria-label="地图与事件">
        <header className="flex items-center gap-2.5 border-b border-border bg-[var(--card-elevated)] px-4 py-3">
          <Search className="h-4 w-4 text-primary" />
          <input
            placeholder="快速搜索地图编号、名称或事件..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            aria-label="关闭"
            onClick={() => picker.current?.close()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        {!mapList.length && !eventList.length ? (
          <p className="p-8 text-center text-sm text-muted-foreground">没有匹配的地图或事件</p>
        ) : (
          <div className="grid max-h-[60vh] grid-cols-2 divide-x divide-border overflow-hidden">
            <section className="overflow-y-auto p-3">
              <h3 className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                地图 ({mapList.length})
              </h3>
              <div className="space-y-1">
                {mapList.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-current={m.id === map}
                    onClick={() => pick(m.id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition",
                      m.id === map
                        ? "bg-primary/15 font-semibold text-primary"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    <span className="font-mono text-[11px] text-muted-foreground">#{m.id}</span>
                    <span className="truncate">{m.name || "未命名地图"}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="overflow-y-auto p-3">
              <h3 className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {mapName} · 事件 ({eventList.length})
              </h3>
              <div className="space-y-1">
                {eventList.map((e) => (
                  <button
                    key={e.eventId}
                    type="button"
                    aria-current={e.eventId === id}
                    onClick={() => pick(map, e.eventId)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition",
                      e.eventId === id
                        ? "bg-primary/15 font-semibold text-primary"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        #{e.eventId}
                      </span>
                      <span className="truncate">{e.name || "未命名事件"}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {hasDraft(root, map, e.eventId) ? "已暂存" : `${e.x},${e.y}`}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </dialog>
    </div>
  );
}

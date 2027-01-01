import { useEffect, useRef, useState } from "react";
import { Events } from "@wailsio/runtime";
import {
  ArrowUpRight,
  BookOpen,
  Code2,
  Copy,
  Filter,
  FolderOpen,
  History,
  MapPinned,
  Moon,
  Network,
  PanelsTopLeft,
  RotateCcw,
  ScrollText,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { useWorkspaceValue } from "./hooks/useWorkspaceValue";
import { VariableDialog } from "./components/VariableDialog";
import { ScanInfo } from "./components/ScanInfo";
import { draftFrame } from "./components/event/useEventDraft";
import { cn, formatLocation, kindBadgeClass, kindLabel } from "./lib/utils";
import {
  AppService,
  ClipboardService,
  EventService,
  IndexService,
} from "../bindings/rpgScriptTool/internal/service";
import type {
  EventDetail,
  MapEventTile,
  NamedID,
  VariableCall,
  VariableSummary,
} from "../bindings/rpgScriptTool/internal/model/models";
import Dashboard from "./pages/Dashboard";
import EventManager from "./pages/EventManager";
import { ToastProvider, useToast } from "./components/ui/Toast";
import { EventBook } from "./components/event/EventBook";
import { EventEditorDialog } from "./components/event/EventEditorDialog";
import { ProjectShelf } from "./components/ProjectShelf";
import { RelationBrowser } from "./components/RelationBrowser";
import { useTheme } from "./hooks/useTheme";
import "./workspace.css";

export default function App() {
  return (
    <ToastProvider>
      <Workspace />
    </ToastProvider>
  );
}

const tabs = ["事件编辑", "变量索引", "关系图谱", "事件画布", "工程概览"] as const;
const tabMeta: Record<
  (typeof tabs)[number],
  { icon: typeof ScrollText; desc: string }
> = {
  事件编辑: { icon: ScrollText, desc: "指令阅读与编辑" },
  变量索引: { icon: BookOpen, desc: "变量与引用追踪" },
  关系图谱: { icon: Network, desc: "跨来源关系探索" },
  事件画布: { icon: Workflow, desc: "节点编排与分组" },
  工程概览: { icon: PanelsTopLeft, desc: "统计、设置与快照" },
};
type Tab = (typeof tabs)[number];

const scopes = ["全部", "写入", "判断", "读取"] as const;
const groups: Record<string, string[]> = {
  全部: [],
  写入: ["script_set", "script_add"],
  判断: ["condition", "te_switch"],
  读取: ["script_get"],
};
const kinds: Record<string, string> = {
  script_set: "赋值 (Set)",
  script_add: "累加 (Add)",
  condition: "条件分支",
  te_switch: "TE 判断",
  script_get: "读取 (Get)",
};

function currentReference(event: EventDetail, call: VariableCall) {
  const cmd = event.pages?.[call.pageIndex]?.list?.[call.lineNo - 1];
  if (!cmd || !call.raw) return false;
  const args = cmd.parameters ?? [];
  if (call.kind === "condition") {
    return (
      cmd.code === 111 &&
      args[0] === 12 &&
      typeof args[1] === "string" &&
      args[1].includes(call.raw)
    );
  }
  const codes = call.kind === "te_switch" ? [108, 408] : [355, 655];
  return codes.includes(cmd.code) && typeof args[0] === "string" && args[0].includes(call.raw);
}

function Workspace() {
  const [path, setPath] = useState("");
  const [ready, setReady] = useState(false);
  const { isDark, toggle } = useTheme();
  const toast = useToast();

  useEffect(() => {
    let live = true;
    AppService.GetDashboard()
      .then((d) => {
        if (live) setPath(d.projectPath);
      })
      .catch((e) => toast.push(String(e), "err"))
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [toast]);

  if (!ready) {
    return (
      <div className="studio-ambient flex h-screen w-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-600 text-[#0b0d12] shadow-[0_8px_30px_rgba(245,165,36,0.35)]">
            <Sparkles className="h-6 w-6 animate-pulse" />
          </div>
          <span className="text-xs font-medium tracking-wider text-muted-foreground">
            正在启动星笺工坊…
          </span>
        </div>
      </div>
    );
  }

  if (!path) {
    return (
      <div className="studio-ambient studio-dot-grid flex h-screen w-screen flex-col overflow-hidden bg-background">
        <header className="flex items-center justify-between px-6 py-4">
          <div className="w-60">
            <ProjectShelf path={path} change={setPath} />
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-label="切换主题"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:text-foreground"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-2xl rounded-3xl border border-[var(--border-strong)] bg-card/90 p-10 text-center shadow-[var(--shadow-float)] backdrop-blur-xl">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-600 text-[#0b0d12] shadow-[0_12px_36px_rgba(245,165,36,0.38)]">
              <Sparkles className="h-8 w-8 stroke-[2.2]" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              RPG Script Studio
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
              从游戏目录开启星笺工坊
            </h1>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
              在 RPG Maker 工程中精准追踪每一次{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary">
                $hypmod
              </code>{" "}
              变量读写与 TE 条件判断，直达地图事件页并安全编辑脚本指令。
            </p>

            <div className="mt-7 flex justify-center">
              <button
                type="button"
                onClick={() => document.querySelector<HTMLButtonElement>(".book-name")?.click()}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_-6px_rgba(245,165,36,0.55)] transition hover:bg-primary-hover"
              >
                <FolderOpen className="h-4 w-4" />
                添加 RPG Maker 工程
              </button>
            </div>

            <div className="mt-9 grid gap-3 text-left sm:grid-cols-3">
              {[
                {
                  icon: ScrollText,
                  title: "事件指令工坊",
                  desc: "双栏浏览地图与事件，易读 / 原文一键切换与本地暂存",
                },
                {
                  icon: BookOpen,
                  title: "变量引用追踪",
                  desc: "按写入、判断、读取筛选，点击引用直达对应指令行",
                },
                {
                  icon: Network,
                  title: "关系图谱与画布",
                  desc: "可视化跨地图变量关联，节点化编排与分组管理事件",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-border bg-[var(--bg-subtle)]/75 p-4"
                >
                  <item.icon className="mb-2 h-4 w-4 text-primary" />
                  <div className="text-xs font-semibold text-foreground">{item.title}</div>
                  <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {item.desc}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return <Session key={path} root={path} change={setPath} />;
}

function Session({ root, change }: { root: string; change: (p: string) => void }) {
  const key = "star.position:" + root;
  const [tab, show] = useWorkspaceValue<Tab>(root, "tab", "事件编辑", tabs);
  const [recent, storeRecent] = useWorkspaceValue<number>(root, "event", 0);
  const setRecent = (id?: number) => storeRecent(id ?? 0);
  const [selected, manage] = useState<VariableSummary | null>(null);
  const [maps, setMaps] = useState<NamedID[]>([]);
  const [mapsReady, setMapsReady] = useState(false);
  const [canvasMap, setCanvasMap] = useWorkspaceValue<number>(root, "canvasMap", 0);
  const [map, setMap] = useState(0);
  const [events, setEvents] = useState<MapEventTile[]>([]);
  const [vars, setVars] = useState<VariableSummary[]>([]);
  const [version, bump] = useState(0);
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [location, locate] = useState<{ page?: number; line?: number }>({});
  const [focus, choose] = useWorkspaceValue<string>(root, "variable", "");
  const [direct, setDirect] = useState(false);
  const [term, setTerm] = useWorkspaceValue<string>(root, "variableQuery", "");
  const [scope, setScope] = useWorkspaceValue<string>(root, "scope", "全部", scopes);
  const [kind, setKind] = useWorkspaceValue<string>(root, "kind", "", [
    "",
    ...Object.keys(kinds),
  ]);
  const [source, setSource] = useWorkspaceValue<string>(root, "source", "", [
    "",
    "common",
    "map",
    "js",
  ]);
  const [hits, setHits] = useState<Set<string> | null>(null);
  const [filterError, setFilterError] = useState(false);
  const filtering = !!(kind || source || scope !== "全部");
  const operations = kind ? [kind] : groups[scope];

  useEffect(() => {
    setHits(null);
    setFilterError(false);
    if (tab !== "变量索引" || !filtering) return;
    let live = true;
    IndexService.FilterReferences(kind ? [kind] : groups[scope], source)
      .then((names) => {
        if (live) setHits(new Set(names));
      })
      .catch(() => {
        if (live) setFilterError(true);
      });
    return () => {
      live = false;
    };
  }, [scope, kind, source, tab, version, filtering]);

  const [matchesByName, setMatches] = useState<Set<string>>(new Set());
  useEffect(() => {
    setMatches(new Set());
    if (!term.trim() || tab !== "变量索引") return;
    let live = true;
    const timer = window.setTimeout(() => {
      IndexService.ListVariables(term.trim())
        .then((rows) => {
          if (live) setMatches(new Set((rows ?? []).map((v) => v.name)));
        })
        .catch((e) => {
          if (live) fail(e);
        });
    }, 130);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term, version, tab]);

  const [traces, setTraces] = useState<VariableCall[]>([]);
  const [traceStatus, setTraceStatus] = useState("");
  const [query, search] = useState("");
  const finder = useRef<HTMLDialogElement>(null);
  const [results, setResults] =
    useState<Awaited<ReturnType<typeof EventService.SearchDialogue>>>();
  const [message, setMessage] = useState("");

  useEffect(() => {
    setResults(undefined);
    setMessage("");
    if (!query.trim()) return;
    let live = true;
    let request: ReturnType<typeof EventService.SearchDialogue> | undefined;
    const timer = window.setTimeout(() => {
      setMessage("正在搜索各地图的事件和对白…");
      request = EventService.SearchDialogue(query.trim());
      request
        .then((data) => {
          if (!live) return;
          setResults(data);
          setMessage(
            data.truncated
              ? "仅显示前 100 条，请缩小搜索范围。"
              : data.hits?.length
                ? ""
                : "没有匹配的事件或对白。"
          );
        })
        .catch((e) => {
          if (live) setMessage(`地图检索失败：${String(e)}`);
        });
    }, 280);
    return () => {
      live = false;
      window.clearTimeout(timer);
      request?.cancel?.();
    };
  }, [query, version]);

  const { isDark, toggle } = useTheme();
  const toast = useToast();
  const fail = (e: unknown) => toast.push(String(e), "err");

  useEffect(() => {
    const refresh = () => bump((n) => n + 1);
    const offIndex = Events.On("index:updated", refresh);
    const offScan = Events.On("scan:done", refresh);
    return () => {
      offIndex();
      offScan();
    };
  }, []);

  useEffect(() => {
    let live = true;
    EventService.ListAllMaps()
      .then((data) => {
        if (!live) return;
        const list = data || [];
        setMaps(list);
        let old = 0;
        try {
          old = Number(localStorage.getItem(key));
        } catch (e) {
          fail(e);
        }
        setMap(list.find((m) => m.id === old)?.id || list[0]?.id || 0);
      })
      .catch(fail)
      .finally(() => {
        if (live) setMapsReady(true);
      });
    return () => {
      live = false;
    };
  }, [root]);

  useEffect(() => {
    if (!map) return;
    let live = true;
    setEvents([]);
    EventService.ListMapEvents(map)
      .then((data) => {
        if (live) setEvents(data || []);
      })
      .catch(fail);
    try {
      localStorage.setItem(key, String(map));
    } catch (e) {
      fail(e);
    }
    return () => {
      live = false;
    };
  }, [map, version]);

  useEffect(() => {
    let live = true;
    IndexService.ListVariables("")
      .then((data) => {
        if (live) setVars(data || []);
      })
      .catch(fail);
    return () => {
      live = false;
    };
  }, [version]);

  // Filtered variable list for 变量索引
  const visibleVars = vars.filter((v) => {
    if (term.trim() && !matchesByName.has(v.name)) {
      const hay = [v.name, ...(v.previousNames || [])].join(" ").toLowerCase();
      if (!hay.includes(term.trim().toLowerCase())) return false;
    }
    if (filtering && hits && !hits.has(v.name)) return false;
    return true;
  });

  // Auto-select first visible variable in 变量索引 if none focused
  const activeVar =
    visibleVars.find((v) => v.name === focus) ??
    vars.find((v) => v.name === focus) ??
    visibleVars[0] ??
    null;
  const activeVarName = activeVar?.name ?? "";

  useEffect(() => {
    let live = true;
    setTraces([]);
    if (!activeVarName || tab !== "变量索引") {
      setTraceStatus("");
      return;
    }
    setTraceStatus("加载引用中…");
    IndexService.GetVariableTraces(activeVarName)
      .then((data) => {
        if (live) {
          setTraces(data || []);
          setTraceStatus(data?.length ? "" : "暂无引用记录");
        }
      })
      .catch(() => {
        if (live) setTraceStatus("引用加载失败");
      });
    return () => {
      live = false;
    };
  }, [activeVarName, version, tab]);

  function find() {
    search("");
    finder.current?.showModal();
    finder.current?.querySelector("input")?.focus();
  }

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        if (!document.querySelector("[role=dialog],dialog[open]")) find();
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  const ticket = useRef(0);
  async function open(
    mapId: number,
    eventId: number,
    page?: number,
    line?: number,
    call?: VariableCall
  ) {
    finder.current?.close();
    const id = ++ticket.current;
    try {
      const d = await EventService.GetEventDetail(mapId, eventId);
      if (ticket.current === id) {
        if (call && (d.mapId !== call.mapId || d.eventId !== call.eventId || !currentReference(d, call))) {
          return fail("引用已过期，请在工程概览重新扫描后再定位。");
        }
        if (call && !currentReference(draftFrame(root, d).value, call)) {
          return fail("草稿中的引用位置已变化，请从事件编辑打开草稿核对。");
        }
        if (tab === "事件编辑") {
          setMap(mapId);
          setRecent(eventId);
        }
        setDirect(false);
        locate({ page, line });
        setDetail(d);
      }
    } catch (e) {
      if (ticket.current === id) {
        fail(call ? `无法定位引用，请核对工程并重新扫描：${String(e)}` : e);
      }
    }
  }

  function jump(c: VariableCall) {
    if (c.sourceType === "map") {
      void open(c.mapId, c.eventId, c.pageIndex, Math.max(0, c.lineNo - 1), c);
    } else {
      setTerm("");
      setScope("全部");
      setKind("");
      setSource("");
      choose(c.variable);
      show("变量索引");
    }
  }

  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());

  const filteredTraces = traces.filter((c) => {
    if (operations.length && !operations.includes(c.kind)) return false;
    if (source && c.sourceType !== source) return false;
    return true;
  });

  async function copyRaw(text: string) {
    try {
      await ClipboardService.CopyText(text);
      toast.push("已复制脚本原文", "ok");
    } catch (e) {
      fail(e);
    }
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      {/* Left Studio Activity Rail */}
      <aside className="flex w-[224px] shrink-0 flex-col border-r border-[var(--rail-border)] bg-[var(--rail-bg)] p-3">
        <ProjectShelf path={root} change={change} />

        {/* Command Palette Quick Trigger */}
        <button
          type="button"
          onClick={find}
          className="mt-3 flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-[var(--bg-subtle)] px-3 text-xs text-muted-foreground transition hover:border-[var(--border-strong)] hover:bg-card hover:text-foreground"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="flex-1 text-left">快速搜索…</span>
          <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            Ctrl P
          </kbd>
        </button>

        {/* Primary Module Navigation */}
        <nav className="mt-4 flex-1 space-y-1 overflow-y-auto" aria-label="主工作区导航">
          <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/75">
            工作区模块
          </div>
          {tabs.map((t) => {
            const meta = tabMeta[t];
            const Icon = meta.icon;
            const active = tab === t;
            const count =
              t === "事件编辑" ? maps.length : t === "变量索引" ? vars.length : undefined;
            return (
              <button
                key={t}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => show(t)}
                className={cn(
                  "group relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all",
                  active
                    ? "bg-primary/14 text-foreground shadow-[inset_0_0_0_1px_rgba(245,165,36,0.28)]"
                    : "text-muted-foreground hover:bg-card/80 hover:text-foreground"
                )}
              >
                {active && (
                  <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-primary shadow-[0_0_10px_var(--primary)]" />
                )}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className={cn("text-[13px] leading-tight", active ? "font-semibold" : "font-medium")}>
                    {t}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-muted-foreground/80">
                    {meta.desc}
                  </div>
                </div>
                {typeof count === "number" && count > 0 && (
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                      active
                        ? "bg-primary/20 font-semibold text-primary"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Telemetry & Theme Dock */}
        <div className="mt-3 space-y-2 border-t border-border pt-3">
          <ScanInfo root={root} version={version} />
          <button
            type="button"
            onClick={toggle}
            className="flex h-8 w-full items-center justify-between rounded-lg border border-border bg-card/70 px-2.5 text-xs text-muted-foreground transition hover:border-[var(--border-strong)] hover:text-foreground"
          >
            <span className="inline-flex items-center gap-2">
              {isDark ? <Moon className="h-3.5 w-3.5 text-amber-400" /> : <Sun className="h-3.5 w-3.5 text-amber-600" />}
              <span>{isDark ? "星夜深色" : "素笺浅色"}</span>
            </span>
            <span className="text-[10px] opacity-70">切换</span>
          </button>
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {tab === "事件编辑" && (
          <EventBook
            root={root}
            maps={maps}
            map={map}
            events={events}
            recent={recent}
            version={version}
            editing={!!detail}
            select={(m, e) => {
              setMap(m);
              setRecent(e);
            }}
            edit={(d, page, line, isDirect) => {
              setDirect(isDirect);
              locate({ page, line });
              setDetail(d);
            }}
            canvas={() => {
              setCanvasMap(map);
              show("事件画布");
            }}
          />
        )}

        {tab === "变量索引" && (
          <div className="flex h-full min-h-0 flex-1 overflow-hidden">
            {/* Master Variable List */}
            <section className="flex w-[360px] shrink-0 flex-col border-r border-border bg-[var(--bg-subtle)]/65">
              <div className="space-y-3 border-b border-border p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-[15px] font-semibold tracking-tight text-foreground">
                      变量索引
                    </h1>
                    <p className="text-[11px] text-muted-foreground">
                      共 {vars.length} 个变量 · 当前显示 {visibleVars.length} 个
                    </p>
                  </div>
                  {(term || filtering) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTerm("");
                        setScope("全部");
                        setKind("");
                        setSource("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3" />
                      重置
                    </button>
                  )}
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    placeholder="搜索变量名、曾用名或拼音…"
                    className="h-9 w-full rounded-xl border border-input bg-card pl-8 pr-8 text-xs text-foreground outline-none transition placeholder:text-muted-foreground/75 focus:border-primary focus:ring-2 focus:ring-ring"
                  />
                  {term && (
                    <button
                      type="button"
                      onClick={() => setTerm("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Scope Segmented Pills */}
                <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-card p-1">
                  {scopes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={scope === s}
                      onClick={() => {
                        setScope(s);
                        setKind("");
                      }}
                      className={cn(
                        "rounded-lg py-1 text-xs font-medium transition",
                        scope === s
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {/* Fine-grained Kind & Source Selectors */}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="按操作类型筛选"
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                    className="h-8 rounded-lg border border-input bg-card px-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="">全部操作类型</option>
                    {Object.entries(kinds).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="按来源筛选"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    className="h-8 rounded-lg border border-input bg-card px-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="">全部来源</option>
                    <option value="map">地图事件</option>
                    <option value="common">公共事件</option>
                    <option value="js">JS 脚本</option>
                  </select>
                </div>

                {filterError && (
                  <div className="rounded-lg border border-danger-border bg-danger-bg px-2.5 py-1.5 text-[11px] text-danger-fg">
                    筛选请求失败，已展示本地列表
                  </div>
                )}
              </div>

              {/* Variable List */}
              <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
                {visibleVars.length === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    <Filter className="mb-2 h-6 w-6 opacity-50" />
                    没有匹配的变量
                  </div>
                ) : (
                  <div className="space-y-1">
                    {visibleVars.map((v) => {
                      const isActive = v.name === activeVarName;
                      return (
                        <button
                          key={v.name}
                          type="button"
                          aria-expanded={isActive}
                          onClick={() => choose(v.name)}
                          className={cn(
                            "star-row flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all",
                            isActive
                              ? "border-primary/45 bg-primary/12 text-foreground shadow-xs"
                              : "border-transparent bg-transparent text-foreground/85 hover:bg-card/85"
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] font-semibold">{v.name}</span>
                              {v.previousNames && v.previousNames.length > 0 && (
                                <span
                                  title={`曾用名：${v.previousNames.join("、")}`}
                                  className="inline-flex shrink-0 items-center rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground"
                                >
                                  <History className="h-2.5 w-2.5" />
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span>
                                估值{" "}
                                <strong className="font-mono text-foreground/85">
                                  {v.estValue || "—"}
                                </strong>
                              </span>
                              <span>·</span>
                              <span className="font-mono">
                                S:{v.setCount} C:{v.condCount} T:{v.teCount}
                              </span>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-lg px-2 py-0.5 font-mono text-xs font-semibold tabular-nums",
                              isActive
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {v.callCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Right Detail Trace Inspector */}
            <main className="studio-ambient flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
              {!activeVar ? (
                <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                  <BookOpen className="mb-3 h-10 w-10 text-muted-foreground/40" />
                  <p className="text-sm font-medium text-foreground">选择一个变量查看完整调用链</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    可从左侧按名称、拼音、写入/判断/读取状态进行筛选
                  </p>
                </div>
              ) : (
                <>
                  <header className="border-b border-border bg-card/70 px-6 py-4 backdrop-blur-md">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="truncate text-xl font-bold tracking-tight text-foreground">
                            {activeVar.name}
                          </h2>
                          <span className="rounded-lg border border-primary/30 bg-primary/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary">
                            估值：{activeVar.estValue || "未知"}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <span>
                            总引用{" "}
                            <strong className="font-mono text-foreground">
                              {activeVar.callCount}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Set <strong className="font-mono text-foreground">{activeVar.setCount}</strong>
                          </span>
                          <span>
                            Cond <strong className="font-mono text-foreground">{activeVar.condCount}</strong>
                          </span>
                          <span>
                            TE <strong className="font-mono text-foreground">{activeVar.teCount}</strong>
                          </span>
                          {activeVar.previousNames && activeVar.previousNames.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <History className="h-3 w-3" />
                                曾用名：{activeVar.previousNames.join("、")}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => manage(activeVar)}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-[0_4px_16px_-4px_rgba(245,165,36,0.45)] transition hover:bg-primary-hover"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        生成指令与管理
                      </button>
                    </div>
                  </header>

                  <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                    {traceStatus ? (
                      <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
                        {traceStatus}
                      </div>
                    ) : filteredTraces.length === 0 ? (
                      <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
                        当前筛选条件下没有引用记录
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredTraces.map((c, idx) => (
                          <div
                            key={`${c.sourceType}:${c.mapId}:${c.eventId}:${c.pageIndex}:${c.lineNo}:${idx}`}
                            className="group rounded-2xl border border-border bg-card p-3.5 transition-all hover:border-primary/45 hover:bg-[var(--card-elevated)]"
                            style={{ boxShadow: "var(--shadow-card)" }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className={cn(
                                    "inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
                                    kindBadgeClass(c.kind)
                                  )}
                                >
                                  {kindLabel(c.kind)}
                                </span>
                                <span className="truncate text-xs font-medium text-foreground">
                                  {formatLocation(c)}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {c.raw && (
                                  <button
                                    type="button"
                                    onClick={() => copyRaw(c.raw)}
                                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-[var(--bg-subtle)] px-2 text-[11px] text-muted-foreground transition hover:text-foreground"
                                  >
                                    <Copy className="h-3 w-3" />
                                    复制
                                  </button>
                                )}
                                {c.sourceType === "map" && (
                                  <button
                                    type="button"
                                    onClick={() => jump(c)}
                                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-primary/14 px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                                  >
                                    定位指令
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            {c.raw && (
                              <pre className="mt-2.5 overflow-x-auto rounded-xl border border-border/70 bg-[var(--code-bg)] px-3 py-2 font-mono text-xs text-[var(--code-fg)]">
                                {c.raw}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </main>
          </div>
        )}

        {tab === "关系图谱" && (
          <RelationBrowser projectRoot={root} version={version} variables={vars} jump={jump} />
        )}

        {tab === "事件画布" && mapsReady && (
          <div className="h-full min-h-0 flex-1 overflow-hidden">
            <EventManager
              onBack={() => show("事件编辑")}
              projectRoot={root}
              initialMap={canvasMap || map}
              onMapChange={(m) => setCanvasMap(m)}
            />
          </div>
        )}

        {tab === "工程概览" && (
          <div className="h-full min-h-0 flex-1 overflow-y-auto">
            <Dashboard onProject={change} />
          </div>
        )}
      </div>

      {/* Variable Management Dialog */}
      <VariableDialog
        variable={selected}
        open={!!selected}
        onClose={() => manage(null)}
        onRenamed={() => {
          manage(null);
          bump((n) => n + 1);
        }}
      />

      {/* Full Event Editor Dialog */}
      <EventEditorDialog
        detail={detail}
        open={!!detail}
        projectRoot={root}
        directEdit={direct}
        initialPage={location.page}
        initialLine={location.line}
        onClose={() => setDetail(null)}
        onSaved={() => {
          bump((n) => n + 1);
        }}
      />

      {/* Raycast-style Global Command Palette (Ctrl+P) */}
      <dialog ref={finder} className="studio-dialog" aria-label="全局快速检索">
        <header className="flex items-center gap-3 border-b border-border bg-[var(--card-elevated)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-primary" />
          <input
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="搜索地图、事件、对白文本或 $hypmod 变量…"
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
          <button
            type="button"
            aria-label="关闭"
            onClick={() => finder.current?.close()}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="max-h-[62vh] overflow-y-auto p-3">
          {message && (
            <div className="mb-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs text-muted-foreground">
              {message}
            </div>
          )}

          {/* Dialogue / Event Hits */}
          {results?.hits && results.hits.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                事件与对白匹配 ({results.hits.length})
              </div>
              <div className="space-y-1">
                {results.hits.map((hit, i) => (
                  <button
                    key={`hit-${hit.mapId}-${hit.eventId}-${hit.page}-${hit.line}-${i}`}
                    type="button"
                    onClick={() =>
                      open(
                        hit.mapId,
                        hit.eventId,
                        Math.max(0, (hit.page || 1) - 1),
                        Math.max(0, (hit.line || 1) - 1)
                      )
                    }
                    className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2 text-left transition hover:bg-primary/10"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <strong className="text-foreground">
                        {hit.mapName || `地图 #${hit.mapId}`} › {hit.eventName || `事件 #${hit.eventId}`}
                      </strong>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        P{hit.page} · L{hit.line}
                      </span>
                    </div>
                    {hit.text && (
                      <span className="truncate text-xs text-muted-foreground">{hit.text}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Current Map Events (when query empty) */}
          {!query.trim() && events.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                当前地图事件
              </div>
              <div className="space-y-1">
                {events.slice(0, 12).map((e) => (
                  <button
                    key={"e" + e.eventId}
                    type="button"
                    onClick={() => open(map, e.eventId)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-primary/10"
                  >
                    <span className="flex items-center gap-2 font-medium text-foreground">
                      <Code2 className="h-3.5 w-3.5 text-primary" />
                      {e.name || `事件 #${e.eventId}`}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      EV#{e.eventId} ({e.x},{e.y})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matching Variables */}
          {vars.filter((v) => matches([v.name, ...(v.previousNames || [])].join(" "))).length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                变量
              </div>
              <div className="space-y-1">
                {vars
                  .filter((v) => matches([v.name, ...(v.previousNames || [])].join(" ")))
                  .slice(0, 20)
                  .map((v) => (
                    <button
                      key={"v" + v.name}
                      type="button"
                      onClick={() => {
                        finder.current?.close();
                        setScope("全部");
                        setKind("");
                        setSource("");
                        setTerm("");
                        choose(v.name);
                        show("变量索引");
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-primary/10"
                    >
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                        {v.name}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {v.callCount} 处引用
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Matching Maps */}
          {maps.filter((m) => matches(m.name)).length > 0 && (
            <div>
              <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                地图
              </div>
              <div className="space-y-1">
                {maps
                  .filter((m) => matches(m.name))
                  .slice(0, 20)
                  .map((m) => (
                    <button
                      key={"m" + m.id}
                      type="button"
                      onClick={() => {
                        finder.current?.close();
                        setRecent(undefined);
                        setMap(m.id);
                        show("事件编辑");
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-primary/10"
                    >
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <MapPinned className="h-3.5 w-3.5 text-sky-400" />
                        {m.name}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">#{m.id}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}

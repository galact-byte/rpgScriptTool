import { useEffect, useRef, useState } from "react";
import { Events } from "@wailsio/runtime";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  CONTENT_TRANSITION,
  SPRING_INDICATOR,
  VIEW_TRANSITION,
} from "./lib/motion";
import {
  BookOpen,
  ChevronRight,
  Copy,
  FolderOpen,
  Moon,
  Network,
  PanelsTopLeft,
  ScrollText,
  Search,
  Sparkles,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { useWorkspaceValue } from "./hooks/useWorkspaceValue";
import { VariableDialog } from "./components/VariableDialog";
import { ScanInfo } from "./components/ScanInfo";
import { draftFrame } from "./components/event/useEventDraft";
import { formatLocation } from "./lib/utils";
import { AppService, ClipboardService, EventService, IndexService } from "../bindings/rpgScriptTool/internal/service";
import type {
  EventDetail,
  NamedID,
  MapEventTile,
  VariableCall,
  VariableSummary,
} from "../bindings/rpgScriptTool/internal/model/models";
import Dashboard from "./pages/Dashboard";
import EventManager from "./pages/EventManager";
import { ToastProvider, useToast } from "./components/ui/Toast";
import { Select } from "./components/ui/Input";
import { EventBook } from "./components/event/EventBook";
import { EventEditorDialog } from "./components/event/EventEditorDialog";
import { ProjectShelf } from "./components/ProjectShelf";
import { RelationBrowser } from "./components/RelationBrowser";
import { sourceTitle, action } from "./components/RelationMap";
import { useTheme } from "./hooks/useTheme";
import "./workspace.css";
import "./book.css";
import "./workspace-pages.css";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <Workspace />
      </ToastProvider>
    </MotionConfig>
  );
}

const tabs = ["事件编辑", "变量索引", "关系图谱", "事件画布", "工程概览"] as const;
const tabIcons = {
  事件编辑: ScrollText,
  变量索引: BookOpen,
  关系图谱: Network,
  事件画布: Workflow,
  工程概览: PanelsTopLeft,
};
const tabShort = {
  事件编辑: "剧本",
  变量索引: "变量",
  关系图谱: "关系",
  事件画布: "画布",
  工程概览: "概览",
} as const;
type Tab = (typeof tabs)[number];

const scopes = ["全部", "写入", "判断", "读取"];
const groups: Record<string, string[]> = {
  全部: [],
  写入: ["script_set", "script_add"],
  判断: ["condition", "te_switch"],
  读取: ["script_get"],
};
const kinds: Record<string, string> = {
  script_set: "赋值",
  script_add: "累加",
  condition: "普通条件",
  te_switch: "TE 判断",
  script_get: "读取变量",
};

function currentReference(event: EventDetail, call: VariableCall) {
  const cmd = event.pages?.[call.pageIndex]?.list?.[call.lineNo - 1];
  if (!cmd || !call.raw) return false;
  const args = cmd.parameters ?? [];
  if (call.kind === "condition")
    return cmd.code === 111 && args[0] === 12 && typeof args[1] === "string" && args[1].includes(call.raw);
  const codes = call.kind === "te_switch" ? [108, 408] : [355, 655];
  return codes.includes(cmd.code) && typeof args[0] === "string" && args[0].includes(call.raw);
}

function Workspace() {
  const [path, setPath] = useState("");
  const [ready, setReady] = useState(false);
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
  return (
    <div className="stage">
      {ready && path ? (
        <Session key={path} root={path} change={setPath} />
      ) : (
        <Lobby path={path} change={setPath} ready={ready} />
      )}
    </div>
  );
}

function Seal() {
  return (
    <div className="stage-seal" title="夜牒 — RPG Script Tool" aria-hidden="true">
      夜牒
    </div>
  );
}

function Lobby({
  path,
  change,
  ready,
}: {
  path: string;
  change: (p: string) => void;
  ready: boolean;
}) {
  return (
    <>
      <aside className="stage-rail">
        <Seal />
      </aside>
      <header className="stage-mast">
        <ProjectShelf path={path} change={change} />
        <span className="stage-wordmark">夜牒</span>
      </header>
      {ready && !path && (
        <main className="stage-poster">
          <p className="stage-kicker">RPG Maker · $hypmod</p>
          <h1>
            把散落的剧本
            <em>收回灯下</em>
          </h1>
          <p className="stage-lead">
            打开含有 <code>data/MapInfos.json</code> 与 <code>js/</code> 的工程根目录，顺着变量读写找到事件页，再改指令。
          </p>
          <button type="button" onClick={() => document.querySelector<HTMLButtonElement>(".book-name")?.click()}>
            <FolderOpen size={17} />
            打开工程
          </button>
          <ol className="stage-steps">
            <li>
              <b>01</b>
              选工程
            </li>
            <li>
              <b>02</b>
              翻事件
            </li>
            <li>
              <b>03</b>
              追变量
            </li>
          </ol>
        </main>
      )}
    </>
  );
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
  const [kind, setKind] = useWorkspaceValue<string>(root, "kind", "", ["", ...Object.keys(kinds)]);
  const [source, setSource] = useWorkspaceValue<string>(root, "source", "", ["", "common", "map", "js"]);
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
  const [results, setResults] = useState<Awaited<ReturnType<typeof EventService.SearchDialogue>>>();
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
            data.truncated ? "仅显示前 100 条，请缩小搜索范围。" : data.hits?.length ? "" : "没有匹配的事件或对白。"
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

  useEffect(() => {
    let live = true;
    setTraces([]);
    setTraceStatus("加载引用中…");
    if (focus && tab === "变量索引")
      IndexService.GetVariableTraces(focus)
        .then((data) => {
          if (live) {
            setTraces(data || []);
            setTraceStatus(data?.length ? "" : "暂无引用");
          }
        })
        .catch(() => {
          if (live) setTraceStatus("引用加载失败");
        });
    return () => {
      live = false;
    };
  }, [focus, version, tab]);

  function find() {
    search("");
    finder.current?.showModal();
    finder.current?.querySelector("input")?.focus();
  }

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        if (!document.querySelector("[role=dialog],dialog[open]")) find();
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  const ticket = useRef(0);
  async function open(mapId: number, eventId: number, page?: number, line?: number, call?: VariableCall) {
    finder.current?.close();
    const id = ++ticket.current;
    try {
      const d = await EventService.GetEventDetail(mapId, eventId);
      if (ticket.current === id) {
        if (call && (d.mapId !== call.mapId || d.eventId !== call.eventId || !currentReference(d, call)))
          return fail("引用已过期，请在工程概览重新扫描后再定位。");
        if (call && !currentReference(draftFrame(root, d).value, call))
          return fail("草稿中的引用位置已变化，请从事件编辑打开草稿核对。");
        if (tab === "事件编辑") {
          setMap(mapId);
          setRecent(eventId);
        }
        setDirect(false);
        locate({ page, line });
        setDetail(d);
      }
    } catch (e) {
      if (ticket.current === id) fail(call ? `无法定位引用，请核对工程并重新扫描：${String(e)}` : e);
    }
  }

  function jump(c: VariableCall) {
    if (c.sourceType === "map") void open(c.mapId, c.eventId, c.pageIndex, Math.max(0, c.lineNo - 1), c);
    else {
      setTerm("");
      setScope("全部");
      setKind("");
      setSource("");
      choose(c.variable);
      show("变量索引");
    }
  }

  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());

  useEffect(() => {
    if (tab === "变量索引" && focus)
      document.querySelector(".var-item-btn[aria-expanded=true]")?.scrollIntoView({ block: "nearest" });
  }, [tab, focus, vars]);

  const visibleCalls = traces.filter(
    (c) => (!source || c.sourceType === source) && (!operations.length || operations.includes(c.kind))
  );
  const copyReference = (text: string) =>
    ClipboardService.CopyText(text)
      .then(() => toast.push("已复制到剪贴板"))
      .catch(fail);

  const filtered = vars.filter(
    (v) =>
      (matchesByName.has(v.name) ||
        [v.name, ...(v.previousNames ?? [])].some((n) => n.toLowerCase().includes(term.trim().toLowerCase()))) &&
      (!filtering || hits?.has(v.name))
  );

  const focusedVar = vars.find((v) => v.name === focus) ?? null;

  const paletteEvents = !query.trim() ? events.filter((e) => matches(e.name)).slice(0, 12) : [];
  const paletteVars = vars
    .filter((v) => matches([v.name, ...(v.previousNames || [])].join(" ")))
    .slice(0, 20);
  const paletteMaps = maps.filter((m) => matches(m.name)).slice(0, 20);

  return (
    <>
      <aside className="stage-rail">
        <Seal />
        <nav aria-label="工作区">
          {tabs.map((t) => {
            const Icon = tabIcons[t];
            const active = tab === t;
            return (
              <motion.button
                key={t}
                type="button"
                aria-current={active ? "page" : undefined}
                title={t}
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  show(t);
                  if (t === "关系图谱") choose("");
                }}
              >
                {active && (
                  <>
                    <motion.span
                      layoutId="rail-active-bg"
                      className="stage-rail-pill"
                      transition={SPRING_INDICATOR}
                      aria-hidden="true"
                    />
                    <motion.span
                      layoutId="rail-active-bar"
                      className="stage-rail-bar"
                      transition={SPRING_INDICATOR}
                      aria-hidden="true"
                    />
                  </>
                )}
                <Icon size={16} aria-hidden className="relative z-10" />
                <span className="relative z-10">{tabShort[t]}</span>
              </motion.button>
            );
          })}
        </nav>
        <motion.button
          type="button"
          className="stage-theme"
          title={isDark ? "切换浅色模式" : "切换深色模式"}
          whileTap={{ scale: 0.92 }}
          onClick={toggle}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isDark ? "sun" : "moon"}
              initial={{ opacity: 0, rotate: -45, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 45, scale: 0.7 }}
              transition={{ duration: 0.16 }}
              className="inline-flex items-center justify-center"
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </motion.span>
          </AnimatePresence>
          <span>{isDark ? "昼" : "夜"}</span>
        </motion.button>
      </aside>

      <header className="stage-mast">
        <ProjectShelf path={root} change={change} />
        <span className="stage-mast-sep" aria-hidden="true">/</span>
        <div className="stage-mast-title">
          <AnimatePresence mode="wait" initial={false}>
            <motion.strong
              key={tab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
            >
              {tab}
            </motion.strong>
          </AnimatePresence>
        </div>
        <div className="stage-mast-actions">
          <ScanInfo />
          <button type="button" className="stage-search" title="全局搜索 (Ctrl+P)" onClick={find}>
            <Search size={14} />
            <span>搜索地图、事件、对白或变量…</span>
            <kbd>Ctrl P</kbd>
          </button>
        </div>
      </header>

      <div className="stage-body">
        <motion.div
          key={tab}
          className="stage-view"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={VIEW_TRANSITION}
        >
        {tab === "事件编辑" && (
          <EventBook
            root={root}
            map={map}
            maps={maps}
            events={events}
            recent={recent}
            version={version}
            editing={!!detail}
            select={(m, e) => {
              setMap(m);
              setRecent(e);
            }}
            canvas={() => {
              setCanvasMap(map);
              show("事件画布");
            }}
            edit={(d, page, line, direct) => {
              ++ticket.current;
              setDirect(direct);
              setRecent(d.eventId);
              locate({ page, line });
              setDetail(d);
            }}
          />
        )}

        {tab === "变量索引" && (
          <main className="var-workspace">
            <div className="var-toolbar">
              <div className="studio-search-box" style={{ width: "clamp(200px, 26vw, 340px)" }}>
                <Search size={14} />
                <input
                  title="支持变量名、曾用名、拼音和首字母"
                  placeholder="搜索变量名 / 曾用名 / 拼音…"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                />
                {term && (
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    aria-label="清空搜索"
                    onClick={() => setTerm("")}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="book-switch" style={{ marginLeft: 0 }}>
                {scopes.map((s) => {
                  const active = !kind && scope === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setKind("");
                        setScope(s);
                        if (s === "全部") setSource("");
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="var-scope-pill"
                          className="switch-active-pill"
                          transition={SPRING_INDICATOR}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{s}</span>
                    </button>
                  );
                })}
              </div>

              <Select
                className="h-[34px] w-32 text-[13px]"
                aria-label="操作细分"
                value={kind}
                onChange={(e) => {
                  setScope("全部");
                  setKind(e.target.value);
                }}
              >
                <option value="">全部操作</option>
                {Object.entries(kinds).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </Select>

              <Select
                className="h-[34px] w-32 text-[13px]"
                aria-label="引用来源"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">全部来源</option>
                <option value="map">地图事件</option>
                <option value="common">公共事件</option>
                <option value="js">JS 脚本</option>
              </Select>

              <span className="ml-auto text-xs font-medium text-muted-foreground">
                {filtered.length} / {vars.length} 个变量
              </span>
            </div>

            <div className="var-split">
              <section className="var-list-pane" aria-label="变量列表">
                <div className="var-list-scroll">
                  {filtered.map((v) => {
                    const active = v.name === focus;
                    return (
                    <button
                      key={v.name}
                      type="button"
                      className="var-item-btn"
                      aria-expanded={active}
                      onClick={() => choose(v.name)}
                    >
                      {active && (
                        <motion.span
                          layoutId="var-active-bar"
                          className="active-left-bar"
                          transition={SPRING_INDICATOR}
                          aria-hidden="true"
                        />
                      )}
                      <div className="var-item-top">
                        <strong>{v.name}</strong>
                        <span className="var-count-pill">{v.callCount}</span>
                      </div>
                      <div className="var-item-stats">
                        <span>写入 {v.setCount || 0}</span>
                        <span>判断 {(v.condCount || 0) + (v.teCount || 0)}</span>
                        <span>读取 {v.getCount || 0}</span>
                      </div>
                    </button>
                    );
                  })}

                  {filtering && !hits ? (
                    <div className="book-empty-msg">
                      {filterError ? (
                        <>
                          <span>筛选失败</span>
                          <button type="button" className="book-secondary-btn" onClick={() => bump((n) => n + 1)}>
                            重试
                          </button>
                        </>
                      ) : (
                        "筛选中…"
                      )}
                    </div>
                  ) : (
                    !filtered.length && (
                      <div className="book-empty-msg">
                        {vars.length ? "没有匹配的变量。" : "还没有变量，可到工程概览扫描工程或登记变量。"}
                      </div>
                    )
                  )}
                </div>
              </section>

              <section className="var-detail-pane" aria-label="变量引用详情">
                {focusedVar ? (
                  <motion.div
                    key={focusedVar.name}
                    className="flex min-h-0 flex-1 flex-col"
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={CONTENT_TRANSITION}
                  >
                    <div className="var-detail-head">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-bold text-foreground">{focusedVar.name}</h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          共 {focusedVar.callCount} 处引用 · 写入 {focusedVar.setCount || 0} · 判断{" "}
                          {(focusedVar.condCount || 0) + (focusedVar.teCount || 0)} · 读取 {focusedVar.getCount || 0}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" className="book-primary" onClick={() => manage(focusedVar)}>
                          <Sparkles size={14} />
                          生成指令与管理
                        </button>
                        <button type="button" className="book-secondary-btn" onClick={() => show("关系图谱")}>
                          <Network size={14} />
                          关系图谱
                        </button>
                      </div>
                    </div>

                    <div className="var-detail-scroll">
                      {traceStatus && (
                        <div className="book-empty-msg">
                          <span>{traceStatus}</span>
                          {traceStatus === "引用加载失败" && (
                            <button type="button" className="book-secondary-btn" onClick={() => bump((n) => n + 1)}>
                              重试
                            </button>
                          )}
                        </div>
                      )}

                      {["修改变量", "条件判断", "读取与其他引用"].map((group, index) => {
                        const calls = visibleCalls.filter(
                          (c) =>
                            (["script_set", "script_add"].includes(c.kind)
                              ? 0
                              : ["condition", "te_switch"].includes(c.kind)
                                ? 1
                                : 2) === index
                        );
                        if (!calls.length) return null;
                        return (
                          <div key={group} className="var-trace-group">
                            <h3>
                              {group} · {calls.length}
                            </h3>
                            <div className="var-trace-list">
                              {calls.map((c, i) => {
                                const content = (
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                      <span className="rounded-md bg-accent px-1.5 py-0.5 font-semibold text-accent-foreground">
                                        {action[c.kind] || c.kind}
                                      </span>
                                      <span className="font-medium text-foreground">{sourceTitle(c)}</span>
                                      <span className="text-muted-foreground">第 {c.lineNo} 行</span>
                                    </div>
                                    {c.raw && (
                                      <div className="pt-0.5">
                                        <code>{c.raw}</code>
                                      </div>
                                    )}
                                  </div>
                                );
                                return c.sourceType === "map" ? (
                                  <button key={i} type="button" className="var-trace-card" onClick={() => jump(c)}>
                                    {content}
                                    <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
                                  </button>
                                ) : (
                                  <div key={i} className="var-trace-card">
                                    {content}
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        className="var-copy-btn inline-flex items-center gap-1"
                                        onClick={() => copyReference(formatLocation(c))}
                                      >
                                        <Copy size={12} />
                                        位置
                                      </button>
                                      {c.raw && (
                                        <button
                                          type="button"
                                          className="var-copy-btn inline-flex items-center gap-1"
                                          onClick={() => copyReference(c.raw)}
                                        >
                                          <Copy size={12} />
                                          原文
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  <div className="book-empty-msg">
                    <BookOpen size={28} className="text-muted-foreground/50" />
                    <p>在左侧选择一个变量，查看所有读写引用并直接跳转定位</p>
                  </div>
                )}
              </section>
            </div>
          </main>
        )}

        {tab === "关系图谱" && (
          <RelationBrowser
            projectRoot={root}
            version={version}
            variables={vars}
            focus={focus}
            choose={choose}
            jump={jump}
          />
        )}
        {tab === "事件画布" && mapsReady && (
          <EventManager
            projectRoot={root}
            initialMap={maps.some((m) => m.id === canvasMap) ? canvasMap : map}
            onMapChange={setCanvasMap}
            onBack={() => show("事件编辑")}
          />
        )}
        {tab === "工程概览" && <Dashboard onProject={change} />}
        </motion.div>
        {selected && (
          <VariableDialog
            open
            variable={selected}
            onClose={() => manage(null)}
            onRenamed={(_, name) => {
              manage(null);
              choose(name);
              setTerm("");
              bump((n) => n + 1);
            }}
          />
        )}
        <EventEditorDialog
          open={!!detail}
          detail={detail}
          projectRoot={root}
          directEdit={direct}
          initialPage={location.page}
          initialLine={location.line}
          onClose={() => setDetail(null)}
          onSaved={() => bump((n) => n + 1)}
        />
      </div>

      <dialog ref={finder} className="star-dialog" aria-label="全局搜索" onClose={() => search("")}>
        <header>
          <Search size={17} className="text-muted-foreground shrink-0" />
          <input
            placeholder="搜索地图、事件、对白或变量…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button type="button" aria-label="关闭" onClick={() => finder.current?.close()}>
            <X size={17} />
          </button>
        </header>
        <div className="dialog-body">
          {message && (
            <p className="px-3 py-2 text-xs text-muted-foreground" role="status">
              {message}
            </p>
          )}
          {!!results?.skipped?.length && (
            <p className="px-3 py-2 text-xs" role="alert">
              部分地图无法读取：{results.skipped.join("、")}
            </p>
          )}

          {!!results?.hits?.length && (
            <>
              <div className="palette-group-label">事件与对白匹配</div>
              {results.hits.map((hit, i) => (
                <button
                  key={i}
                  type="button"
                  className="star-row flex-col !items-start !gap-1"
                  onClick={() => open(hit.mapId, hit.eventId, hit.page, hit.line)}
                >
                  <small>
                    {hit.mapName} · {hit.eventName || `#${hit.eventId}`}{" "}
                    {hit.text && `· 第 ${hit.page + 1} 页 / 第 ${hit.line + 1} 行`}
                  </small>
                  {hit.text && <span className="break-all text-sm">{hit.text}</span>}
                </button>
              ))}
            </>
          )}

          {!!paletteEvents.length && (
            <>
              <div className="palette-group-label">当前地图事件</div>
              {paletteEvents.map((e) => (
                <button
                  type="button"
                  className="star-row"
                  key={"e" + e.eventId}
                  onClick={() => open(map, e.eventId)}
                >
                  <strong>{e.name || `事件 #${e.eventId}`}</strong>
                  <span className="palette-badge">事件</span>
                </button>
              ))}
            </>
          )}

          {!!paletteVars.length && (
            <>
              <div className="palette-group-label">变量</div>
              {paletteVars.map((v) => (
                <button
                  type="button"
                  className="star-row"
                  key={"v" + v.name}
                  onClick={() => {
                    finder.current?.close();
                    setScope("全部");
                    setKind("");
                    setSource("");
                    setTerm("");
                    choose(v.name);
                    show("变量索引");
                  }}
                >
                  <strong>{v.name}</strong>
                  <span className="palette-badge">{v.callCount} 引用</span>
                </button>
              ))}
            </>
          )}

          {!!paletteMaps.length && (
            <>
              <div className="palette-group-label">地图</div>
              {paletteMaps.map((m) => (
                <button
                  type="button"
                  className="star-row"
                  key={"m" + m.id}
                  onClick={() => {
                    finder.current?.close();
                    setRecent(undefined);
                    setMap(m.id);
                    show("事件编辑");
                  }}
                >
                  <strong>{m.name || `地图 #${m.id}`}</strong>
                  <span className="palette-badge">地图 #{m.id}</span>
                </button>
              ))}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

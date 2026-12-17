import { useEffect, useRef, useState } from "react";
import { Events } from "@wailsio/runtime";
import { BookOpen, Network, PanelsTopLeft, ScrollText, Workflow, ChevronRight, Moon, Search, Sun, X } from "lucide-react";
import { useWorkspaceValue } from './hooks/useWorkspaceValue';
import { VariableDialog } from './components/VariableDialog';
import { ScanInfo } from './components/ScanInfo';
import { draftFrame } from './components/event/useEventDraft';
import { formatLocation } from './lib/utils';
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
import { EventBook } from './components/event/EventBook';
import { EventEditorDialog } from "./components/event/EventEditorDialog";
import { ProjectShelf } from "./components/ProjectShelf";
import { RelationBrowser } from './components/RelationBrowser';
import { sourceTitle, action } from "./components/RelationMap";
import { useTheme } from "./hooks/useTheme";
import "./workspace.css";
import './book.css';
import './workspace-pages.css';

export default function App() {
  return (
    <ToastProvider>
      <Workspace />
    </ToastProvider>
  );
}
const tabs = ["事件编辑", "变量索引", "关系图谱", "事件画布", "工程概览"] as const;
const tabIcons = {事件编辑: ScrollText, 变量索引: BookOpen, 关系图谱: Network, 事件画布: Workflow, 工程概览: PanelsTopLeft};
type Tab = (typeof tabs)[number];
const scopes = ['全部','写入','判断','读取'];
const groups: Record<string,string[]> = {全部:[],写入:['script_set','script_add'],判断:['condition','te_switch'],读取:['script_get']};
const kinds: Record<string,string> = {script_set:'赋值',script_add:'累加',condition:'普通条件',te_switch:'TE 判断',script_get:'读取变量'};
function currentReference(event: EventDetail, call: VariableCall) {
  const cmd = event.pages?.[call.pageIndex]?.list?.[call.lineNo - 1];
  if (!cmd || !call.raw) return false;
  const args = cmd.parameters ?? [];
  if (call.kind === 'condition') return cmd.code === 111 && args[0] === 12 && typeof args[1] === 'string' && args[1].includes(call.raw);
  const codes = call.kind === 'te_switch' ? [108,408] : [355,655];
  return codes.includes(cmd.code) && typeof args[0] === 'string' && args[0].includes(call.raw);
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
    <div className="star-shell">
      <header className="star-top">
        <ProjectShelf path={path} change={setPath} />
        {ready && path ? <Session key={path} root={path} change={setPath} /> : <strong>星笺</strong>}
      </header>
      {ready && !path && (
        <div className="star-empty">
          <h1>从游戏目录打开工程</h1>
          <button onClick={() => document.querySelector<HTMLButtonElement>(".book-name")?.click()}>
            添加工程
          </button>
        </div>
      )}
    </div>
  );
}
function Session({ root, change }: { root: string; change: (p: string) => void }) {
  const key = "star.position:" + root;
  const [tab, show] = useWorkspaceValue<Tab>(root,'tab','事件编辑',tabs);
  const [recent, storeRecent] = useWorkspaceValue<number>(root,'event',0);
  const setRecent = (id?: number) => storeRecent(id ?? 0);
  const [selected, manage] = useState<VariableSummary | null>(null);
  const [maps, setMaps] = useState<NamedID[]>([]);
  const [mapsReady, setMapsReady] = useState(false);
  const [canvasMap, setCanvasMap] = useWorkspaceValue<number>(root,'canvasMap',0);
  const [map, setMap] = useState(0);
  const [events, setEvents] = useState<MapEventTile[]>([]);
  const [vars, setVars] = useState<VariableSummary[]>([]);
  const [version, bump] = useState(0);
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [location, locate] = useState<{page?:number;line?:number}>({});
  const [focus, choose] = useWorkspaceValue<string>(root,'variable','');
  const [direct, setDirect] = useState(false);
  const [term, setTerm] = useWorkspaceValue<string>(root,'variableQuery','');
  const [scope, setScope] = useWorkspaceValue<string>(root,'scope','全部',scopes);
  const [kind, setKind] = useWorkspaceValue<string>(root,'kind','',['',...Object.keys(kinds)]);
  const [source, setSource] = useWorkspaceValue<string>(root,'source','',['','common','map','js']);
  const [hits, setHits] = useState<Set<string> | null>(null);
  const [filterError, setFilterError] = useState(false);
  const filtering = !!(kind || source || scope !== '全部');
  const operations = kind ? [kind] : groups[scope];
  useEffect(() => {
    setHits(null); setFilterError(false);
    if (tab !== '变量索引' || !filtering) return;
    let live = true;
    IndexService.FilterReferences(kind ? [kind] : groups[scope], source)
      .then(names => { if (live) setHits(new Set(names)); })
      .catch(() => { if (live) setFilterError(true); });
    return () => { live = false; };
  }, [scope, kind, source, tab, version, filtering]);
  const [matchesByName, setMatches] = useState<Set<string>>(new Set());
  useEffect(() => {
    setMatches(new Set());
    if (!term.trim() || tab !== '变量索引') return;
    let live = true;
    const timer = window.setTimeout(() => {
      IndexService.ListVariables(term.trim()).then(rows => {
        if (live) setMatches(new Set((rows ?? []).map(v => v.name)));
      }).catch(e => { if (live) fail(e); });
    }, 130);
    return () => { live = false; clearTimeout(timer); };
  }, [term, version, tab]);
  const [traces, setTraces] = useState<VariableCall[]>([]);
  const [traceStatus, setTraceStatus] = useState('');
  const [query, search] = useState("");
  const finder = useRef<HTMLDialogElement>(null);
  const [results, setResults] = useState<Awaited<ReturnType<typeof EventService.SearchDialogue>>>();
  const [message, setMessage] = useState('');
  useEffect(() => {
    setResults(undefined);
    setMessage('');
    if (!query.trim()) return;
    let live = true;
    let request: ReturnType<typeof EventService.SearchDialogue> | undefined;
    const timer = window.setTimeout(() => {
      setMessage('正在搜索各地图的事件和对白…');
      request = EventService.SearchDialogue(query.trim());
      request.then(data => {
        if (!live) return;
        setResults(data);
        setMessage(data.truncated ? '仅显示前 100 条，请缩小搜索范围。' : data.hits?.length ? '' : '没有匹配的事件或对白。');
      }).catch(e => {if(live) setMessage(`地图检索失败：${String(e)}`)});
    }, 280);
    return () => {live = false; window.clearTimeout(timer); request?.cancel?.()};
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
      .finally(() => { if (live) setMapsReady(true); });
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
    setTraceStatus('加载引用中…');
    if (focus && tab === '变量索引')
      IndexService.GetVariableTraces(focus)
        .then((data) => {
          if (live) { setTraces(data || []); setTraceStatus(data?.length ? '' : '暂无引用'); }
        })
        .catch(() => { if (live) setTraceStatus('引用加载失败'); });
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
  async function open(mapId: number, eventId: number, page?:number, line?:number, call?:VariableCall) {
    finder.current?.close();
    const id = ++ticket.current;
    try {
      const d = await EventService.GetEventDetail(mapId, eventId);
      if (ticket.current === id) {
        if (call && (d.mapId !== call.mapId || d.eventId !== call.eventId || !currentReference(d, call))) return fail('引用已过期，请在工程概览重新扫描后再定位。');
        if (call && !currentReference(draftFrame(root, d).value, call)) return fail('草稿中的引用位置已变化，请从事件编辑打开草稿核对。');
        if (tab === '事件编辑') {setMap(mapId); setRecent(eventId);}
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
      setTerm(''); setScope('全部'); setKind(''); setSource(''); choose(c.variable);
      show("变量索引");
    }
  }
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  useEffect(() => {
    if (tab === "变量索引" && focus)
      document.querySelector(".star-row[aria-expanded=true]")?.scrollIntoView({ block: "nearest" });
  }, [tab, focus, vars]);
  const visibleCalls = traces.filter(c => (!source || c.sourceType === source) && (!operations.length || operations.includes(c.kind)));
  const copyReference = (text:string) => ClipboardService.CopyText(text).then(() => toast.push('已复制')).catch(fail);
  const variableRow = (v: VariableSummary) => (
    <div key={v.name}>
      <button
        className="star-row"
        aria-expanded={v.name === focus}
        onClick={() => {
          choose(v.name === focus ? "" : v.name);
        }}
      >
        <strong>{v.name}</strong>
        <span>{v.callCount} 处引用　写入 {v.setCount || 0}　判断 {(v.condCount || 0) + (v.teCount || 0)}　读取 {v.getCount || 0}</span>
        <ChevronRight size={16} />
      </button>
      {focus === v.name && (
        <div className="star-traces">
          <button onClick={() => manage(v)}>生成指令与管理</button>
          <button onClick={() => show("关系图谱")}>查看关系图谱</button>
          {traceStatus && <p>{traceStatus}{traceStatus === '引用加载失败' && <button onClick={()=>bump(n=>n+1)}>重试</button>}</p>}
          {['修改变量', '条件判断', '读取与其他引用'].map((group, index) => {
            const calls = visibleCalls.filter(c => (['script_set','script_add'].includes(c.kind) ? 0 : ['condition','te_switch'].includes(c.kind) ? 1 : 2) === index);
            if (!calls.length) return null;
            return <section key={group}><h3>{group} · {calls.length}</h3>{calls.map((c, i) => {
            const text = (
              <>
                <strong>{action[c.kind] || c.kind}</strong> {sourceTitle(c)} · 第 {c.lineNo} 行{" "}
                <code>{c.raw}</code>
              </>
            );
            return c.sourceType === "map" ? (
              <button key={i} onClick={() => jump(c)}>
                {text}
              </button>
            ) : (
              <div key={i} className="flex items-center gap-2 py-1">
                <p className="min-w-0 flex-1 break-all">{text}</p>
                <div className="flex shrink-0 whitespace-nowrap">
                  <button onClick={()=>copyReference(formatLocation(c))}>复制位置</button>
                  {c.raw && <button onClick={()=>copyReference(c.raw)}>复制原文</button>}
                </div>
              </div>
            );
          })}</section>})}
        </div>
      )}
    </div>
  );
  const filtered = vars.filter(v => (matchesByName.has(v.name) || [v.name,...(v.previousNames ?? [])].some(n=>n.toLowerCase().includes(term.trim().toLowerCase()))) && (!filtering || hits?.has(v.name)));
  return (
    <>
      <nav aria-label="工作区">
        {tabs.map((t) => {
          const Icon = tabIcons[t];
          return <button
            key={t}
            aria-current={tab === t ? "page" : undefined}
            onClick={() => {
              show(t);
              if (t === "关系图谱") choose("");
            }}
          >
            <Icon size={18} aria-hidden />{t}
          </button>;
        })}
      </nav>
      <ScanInfo />
      <button title="搜索 (Ctrl+P)" onClick={find}>
        <Search size={17} />
        <kbd>Ctrl P</kbd>
      </button>
      <button title="切换主题" onClick={toggle}>
        {isDark ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <div className="star-body">
        {tab === "事件编辑" && (
          <EventBook root={root} map={map} maps={maps} events={events} recent={recent} version={version} editing={!!detail}
            select={(m,e)=>{setMap(m);setRecent(e)}} canvas={()=>{setCanvasMap(map);show('事件画布')}}
            edit={(d,page,line,direct)=>{++ticket.current;setDirect(direct);setRecent(d.eventId);locate({page,line});setDetail(d)}} />
        )}
        {tab === "变量索引" && (
          <main className="book-desk"><header className="book-path"><h1>变量索引</h1></header>
            <section className="book-sheet"><div className="book-controls">
              <label><Search size={16}/><input title="支持变量名、曾用名、拼音和首字母" placeholder="搜索变量或曾用名" value={term} onChange={e=>setTerm(e.target.value)}/></label>
              <div className="book-switch">{scopes.map(s=><button key={s} aria-pressed={!kind && scope===s} onClick={()=>{setKind('');setScope(s);if(s==='全部')setSource('')}}>{s}</button>)}</div>
              <select className="h-11 rounded border border-border bg-card px-2" aria-label="操作细分" value={kind} onChange={e=>{setScope('全部');setKind(e.target.value)}}>
                <option value="">操作细分</option>{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}
              </select>
              <select className="h-11 rounded border border-border bg-card px-2" aria-label="引用来源" value={source} onChange={e=>setSource(e.target.value)}>
                <option value="">全部来源</option><option value="map">地图事件</option><option value="common">公共事件</option><option value="js">JS 脚本</option>
              </select>
            </div><div className="book-lines book-vars">
            {filtered.map(variableRow)}
            {filtering && !hits ? <p>{filterError ? <>筛选失败 <button onClick={()=>bump(n=>n+1)}>重试</button></> : '筛选中…'}</p> : !filtered.length && <p>{vars.length?'没有匹配的变量。':'还没有变量，可到工程概览扫描工程或登记变量。'}</p>}
            </div></section>
          </main>
        )}
        {tab === "关系图谱" && <RelationBrowser projectRoot={root} version={version} variables={vars} focus={focus} choose={choose} jump={jump} />}
        {tab === "事件画布" && mapsReady && <EventManager projectRoot={root} initialMap={maps.some(m=>m.id===canvasMap) ? canvasMap : map} onMapChange={setCanvasMap} onBack={() => show("事件编辑")} />}
        {tab === "工程概览" && <Dashboard onProject={change} />}
        {selected && <VariableDialog open variable={selected} onClose={() => manage(null)} onRenamed={(_,name) => {
          manage(null); choose(name); setTerm(''); bump(n => n + 1);
        }} />}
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
      <dialog ref={finder} className="star-dialog" aria-label="全局搜索" onClose={() => search('')}>
        <header>
          <Search size={18} />
          <input
            placeholder="搜索地图、事件、对白或变量"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button aria-label="关闭" onClick={() => finder.current?.close()}>
            <X size={18} />
          </button>
        </header>
        {message && <p className="p-2 text-sm" role="status">{message}</p>}
        {!!results?.skipped?.length && <p role="alert">部分地图无法读取：{results.skipped.join('、')}</p>}
        {results?.hits?.map((hit, i) => <button key={i} className="star-row flex-col !items-start !gap-1" onClick={()=>open(hit.mapId,hit.eventId,hit.page,hit.line)}>
          <small>{hit.mapName} · {hit.eventName || `#${hit.eventId}`} {hit.text && `· 第 ${hit.page+1} 页 / 第 ${hit.line+1} 行`}</small>
          {hit.text && <span className="break-all">{hit.text}</span>}
        </button>)}
        {!query.trim() && events
          .filter((e) => matches(e.name))
          .slice(0, 20)
          .map((e) => (
            <button className="star-row" key={"e" + e.eventId} onClick={() => open(map, e.eventId)}>
              <strong>{e.name}</strong>当前地图事件
            </button>
          ))}
        {vars
          .filter((v) => matches([v.name, ...(v.previousNames || [])].join(" ")))
          .slice(0, 30)
          .map((v) => (
            <button
              className="star-row"
              key={"v" + v.name}
              onClick={() => {
                finder.current?.close();
                setScope('全部'); setKind(''); setSource(''); setTerm(''); choose(v.name);
                show("变量索引");
              }}
            >
              <strong>{v.name}</strong>变量
            </button>
          ))}
        {maps
          .filter((m) => matches(m.name))
          .slice(0, 30)
          .map((m) => (
            <button
              className="star-row"
              key={"m" + m.id}
              onClick={() => {
                finder.current?.close();
                setRecent(undefined);
                setMap(m.id);
                show("事件编辑");
              }}
            >
              <strong>{m.name}</strong>地图
            </button>
          ))}
      </dialog>
    </>
  );
}

import { useEffect, useRef, useState, useMemo } from "react";
import { createPortal } from 'react-dom';
import { Events } from "@wailsio/runtime";
import { Explore,Portrait } from './pages/Explore';
import { readAtlas, type Atlas } from './lib/journey';
import { ScanService } from '../bindings/rpgScriptTool/internal/service';
import { Compass, ScanLine, ArrowLeft, ArrowRight, BookOpen, Network, PanelsTopLeft, ScrollText, Workflow, ChevronRight, Moon, Search, Sun, X } from "lucide-react";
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
import { ProjectShelf, type ShelfData } from "./components/ProjectShelf";
import { RelationBrowser } from './components/RelationBrowser';
import { sourceTitle, action } from "./components/RelationMap";
import { useTheme } from "./hooks/useTheme";
import "./workspace.css";
import './companion.css';
import './book.css';
import './workspace-pages.css';

export default function App() {
  return (
    <ToastProvider>
      <Workspace />
    </ToastProvider>
  );
}
const captions = {探索:'探索',事件编辑:'事件',变量索引:'变量',关系图谱:'脉络',事件画布:'画布',工程概览:'概览'};
const tabs = ["探索", "事件编辑", "变量索引", "关系图谱", "事件画布", "工程概览"] as const;
const tabIcons = {探索:Compass,事件编辑: ScrollText, 变量索引: BookOpen, 关系图谱: Network, 事件画布: Workflow, 工程概览: PanelsTopLeft};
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
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const [title,setTitle]=useState<ShelfData>();
  const [draftRequest,requestDrafts]=useState(0);
  const [ready, setReady] = useState(false);
  const toast = useToast();
  useEffect(() => {
    let live = true;
    const off=Events.On('index:updated',()=>{if(live)AppService.GetDashboard().then(d=>{if(live&&d.projectPath)setPath(current=>current||d.projectPath)}).catch(e=>toast.push(String(e),'err'))});
    AppService.GetDashboard()
      .then((d) => {
        if (live) setPath(current=>current||d.projectPath);
      })
      .catch((e) => toast.push(String(e), "err"))
      .finally(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
      off();
    };
  }, [toast]);
  return (
    <div className="star-shell">
      <header ref={setToolbar} className="star-top">
        <ProjectShelf path={path} change={setPath} data={title?.path===path?title:undefined} drafts={()=>requestDrafts(n=>n+1)}/>
        {!path && <strong>星笺</strong>}
      </header>
      {ready && path && toolbar && <Session key={path} toolbar={toolbar} draftRequest={draftRequest} root={path} change={setPath} cover={setTitle} />}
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
function Session({ toolbar, root, change,cover,draftRequest }: { toolbar: HTMLElement; root: string; change: (p: string) => void;cover:(t:ShelfData)=>void;draftRequest:number }) {
  const key = "star.position:" + root;
  const [tab, show] = useWorkspaceValue<Tab>(root,'tab','探索',tabs);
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
  const [category,setCategory]=useState('全部');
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
  const [atlas,setAtlas]=useState<Atlas>();
  const [atlasError,setAtlasError]=useState('');
  useEffect(()=>{cover({path:root,system:atlas?.system,maps:mapsReady?maps:undefined})},[root,atlas,maps,mapsReady,cover]);
  const lastRequest=useRef(draftRequest);
  const [draftView,setDraftView]=useState(0);
  useEffect(()=>{
    if(lastRequest.current!==draftRequest){
      lastRequest.current=draftRequest;
      setDraftView(draftRequest);
      show('工程概览');
    }else if(tab!=='工程概览'&&draftView)setDraftView(0);
  },[draftRequest,tab,draftView,show]);
  const [page,setPage]=useWorkspaceValue<number>(root,'explorePage',0);
  const [canvasView,setCanvasView]=useState('地图点位');
  const [scanning,scan]=useState(false);
  const [trail,move]=useState<{m:number;e:number;p:number}[]>([]);
  const [cursor,seek]=useState(-1);
  function visit(m:number,e:number,p:number){
    const before=trail.slice(0,cursor+1);
    if(!before.length||before[before.length-1].m!==map||before[before.length-1].e!==recent)before.push({m:map,e:recent,p:page});
    const next=[...before,{m,e,p}].slice(-80);move(next);seek(next.length-1);setMap(m);setRecent(e);setPage(p);show('探索');
  }
  function back(delta:number){const step=trail[cursor+delta];if(!step)return;seek(cursor+delta);setMap(step.m);setRecent(step.e);setPage(step.p);show('探索')}
  useEffect(()=>{const keydown=(e:KeyboardEvent)=>{if(!e.altKey||document.querySelector('dialog[open]')||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();back(e.key==='ArrowLeft'?-1:1)};window.addEventListener('keydown',keydown);return()=>window.removeEventListener('keydown',keydown)});
  useEffect(()=>{let live=true;setAtlas(undefined);setAtlasError('');const timer=setTimeout(()=>readAtlas(root).then(a=>{if(live)setAtlas(a)}).catch(e=>{if(live)setAtlasError(String(e))}),150);return()=>{live=false;clearTimeout(timer)}},[root,version]);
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
  const [clue,filterClue]=useState('');
  const dialogue=useMemo(()=>{const pages=new Map<string,string[]>();for(const l of atlas?.links||[]){if(![101,401,405].includes(l.code)||!l.parameters)continue;const key=`${l.Map}/${l.Event}/${l.Page}`;const text=String(l.parameters[l.code===101?4:0]||'');if(!text)continue;const lines=pages.get(key)||[];lines.push(text);pages.set(key,lines)}return pages},[atlas]);
  function samePage(c:VariableCall){return c.sourceType==='js'?[]:dialogue.get(`${c.sourceType==='common'?0:c.mapId}/${c.eventId}/${c.pageIndex}`)||[]}
  const [valueFilter,filterValue]=useState('');
  useEffect(()=>{filterValue('');filterClue('')},[focus,scope,source,kind]);
  const scriptValues=[...new Set(traces.map(c=>c.value).filter(Boolean))];
  const visibleCalls = traces.filter(c => (!clue.trim()||samePage(c).some(s=>s.toLowerCase().includes(clue.trim().toLowerCase()))) && (!valueFilter||c.value===valueFilter) && (!source || c.sourceType === source) && (!operations.length || operations.includes(c.kind)));
  const copyReference = (text:string) => ClipboardService.CopyText(text).then(() => toast.push('已复制')).catch(fail);
  const variableRow = (v: VariableSummary) => (
    <div key={v.name}>
      <button
        className="star-row"
        aria-expanded={v.name === focus}
        onClick={() => {
          choose(v.name);
        }}
      >
        <strong>{v.name}</strong>
        <span>{v.callCount} 处引用　写入 {v.setCount || 0}　判断 {(v.condCount || 0) + (v.teCount || 0)}　读取 {v.getCount || 0}</span>
        <ChevronRight size={16} />
      </button>
    </div>
  );
  const variableDetail = (v:VariableSummary) => (
        <article className="star-traces variable-detail">
          <small>Hypmod / TE · 脚本引用</small>
          <h2>{v.name}</h2>
          <div className="reference-summary"><span>在哪里改变 <b>{v.setCount||0} 处</b></span><span>作为判断条件 <b>{(v.teCount||0)+(v.condCount||0)} 处</b></span><span>读取 <b>{v.getCount||0} 处</b></span></div>
          <button onClick={() => manage(v)}>生成指令与管理</button>
          <button onClick={() => show("关系图谱")}>查看关系图谱</button>
          {traceStatus && <p>{traceStatus}{traceStatus === '引用加载失败' && <button onClick={()=>bump(n=>n+1)}>重试</button>}</p>}
          <input className="p-2" placeholder="按同页人名或对白筛选" value={clue} onChange={e=>filterClue(e.target.value)}/>
          {!!scriptValues.length&&<select aria-label="按脚本数值筛选" value={valueFilter} onChange={e=>filterValue(e.target.value)}><option value="">全部脚本值</option>{scriptValues.map(v=><option key={v}>{v}</option>)}</select>}
          <p className="journey-note">这里显示脚本中的操作与判断，不是存档当前值。</p>
          {(valueFilter||clue)&&!visibleCalls.length&&<p>没有同时符合筛选条件的引用。</p>}
          {['在哪里改变', '影响哪些事件 · 条件判断', '读取与其他引用'].map((group, index) => {
            const calls = visibleCalls.filter(c => (['script_set','script_add'].includes(c.kind) ? 0 : ['condition','te_switch'].includes(c.kind) ? 1 : 2) === index);
            if (!calls.length) return null;
            return <section key={group}><h3>{group} · {calls.length}</h3>{calls.map((c, i) => {
            const text = (
              <>
                <strong>{action[c.kind] || c.kind}</strong> {sourceTitle(c)} · 第 {c.lineNo} 行{" "}
                <code>{c.raw}</code>{c.value&&<small> · {c.operator} {c.value}</small>}
                {samePage(c).length>0&&<small className="block">同页线索（非因果）：{samePage(c).find(s=>s.toLowerCase().includes(clue.trim().toLowerCase()))?.slice(0,90)}</small>}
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
        </article>
  );
  const faces=new Map<string,unknown[]>();
  if(query&&results?.hits?.length)for(const l of atlas?.links||[]){if(l.code===101&&l.parameters?.[0])faces.set(`${l.Map}/${l.Event}/${l.Page}`,l.parameters)}
  const filtered = vars.filter(v => (matchesByName.has(v.name) || [v.name,...(v.previousNames ?? [])].some(n=>n.toLowerCase().includes(term.trim().toLowerCase()))) && (!filtering || hits?.has(v.name)));
  const currentVariable=filtered.find(v=>v.name===focus);
  const firstVariable=filtered[0]?.name;
  useEffect(()=>{
    if(tab==='变量索引'&&!currentVariable&&firstVariable)choose(firstVariable);
  },[tab,currentVariable,firstVariable]);
  return (
    <>
      {createPortal(<>
      <button className="scan-now" disabled={scanning} title="全量扫描当前工程" onClick={async()=>{scan(true);try{await ScanService.StartFullScan();window.dispatchEvent(new Event('scan-started'))}catch(e){fail(e)}finally{scan(false)}}}><ScanLine size={16}/>扫描</button>
      <div className="visit-nav"><button disabled={cursor<=0} title="后退 (Alt+←)" onClick={()=>back(-1)}><ArrowLeft size={16}/></button><button disabled={cursor+1>=trail.length} title="前进 (Alt+→)" onClick={()=>back(1)}><ArrowRight size={16}/></button></div>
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
            <Icon size={18} aria-hidden />{captions[t]}
          </button>;
        })}
      </nav>
      <ScanInfo />
      <button title="搜索 (Ctrl+P)" onClick={find}>
        <Search size={17} />
        <span>输入一句台词、人物、地点…</span><kbd>Ctrl+P</kbd>
      </button>
      <button title="切换主题" onClick={toggle}>
        {isDark ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      </>, toolbar)}
      <div className="star-body">
        {tab==='探索'&&mapsReady&&<Explore key={`${map}-${version}`} root={root} map={map} maps={maps} recent={recent} page={page} visit={visit} atlas={atlas} error={atlasError} retry={()=>bump(n=>n+1)} open={open} layout={()=>{setCanvasMap(map);setCanvasView('地图点位');show('事件画布')}}/>}
        {tab === "事件编辑" && (
          <EventBook atlas={atlas} result={(e,p)=>visit(map,e,p)} root={root} map={map} maps={maps} events={events} recent={recent} version={version} editing={!!detail}
            select={(m,e)=>{setMap(m);setRecent(e)}} canvas={()=>{setCanvasMap(map);show('事件画布')}}
            edit={(d,page,line,direct)=>{++ticket.current;setDirect(direct);setRecent(d.eventId);locate({page,line});setDetail(d)}} />
        )}
        {tab === "变量索引" && (
          <main className="book-desk variable-atlas"><header className="book-path"><h1>变量图鉴</h1><small>Hypmod / TE</small></header>
            <section className="book-sheet"><div className="book-controls">
              <label><Search size={16}/><input title="支持变量名、曾用名、拼音和首字母" placeholder="搜索变量或曾用名" value={term} onChange={e=>setTerm(e.target.value)}/></label>
              <div className="book-switch">{scopes.map(s=><button key={s} aria-pressed={!kind && scope===s} onClick={()=>{setKind('');setScope(s);if(s==='全部')setSource('')}}>{s}</button>)}</div>
              <select className="h-11 rounded border border-border bg-card px-2" aria-label="操作细分" value={kind} onChange={e=>{setScope('全部');setKind(e.target.value)}}>
                <option value="">操作细分</option>{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}
              </select>
              <select className="h-11 rounded border border-border bg-card px-2" aria-label="引用来源" value={source} onChange={e=>setSource(e.target.value)}>
                <option value="">全部来源</option><option value="map">地图事件</option><option value="common">公共事件</option><option value="js">JS 脚本</option>
              </select>
            </div><div className="atlas-pages"><div className="book-lines book-vars">
            {filtered.map(variableRow)}
            {filtering && !hits ? <p>{filterError ? <>筛选失败 <button onClick={()=>bump(n=>n+1)}>重试</button></> : '筛选中…'}</p> : !filtered.length && <p>{term||source||kind||scope!=='全部'?<>没有匹配的变量。<button className="clear-filter" onClick={()=>{setTerm('');setSource('');setKind('');setScope('全部')}}>清除筛选</button></>:'未找到 Hypmod / TE 插件变量。可重新扫描工程，原生变量不在此列。'}</p>}
            </div>{currentVariable?variableDetail(currentVariable):<p className="variable-detail">{firstVariable?'正在读取引用…':'没有可显示的引用'}</p>}</div></section>
          </main>
        )}
        {tab === "关系图谱" && <RelationBrowser projectRoot={root} version={version} variables={vars} focus={focus} choose={choose} jump={jump} />}
        {tab === '事件画布' && mapsReady && <section className="layout-views">
          <header className="book-switch"><h1>事件画布</h1>{['个人布局','地图点位','事件分支'].map(v=><button key={v} aria-pressed={canvasView===v} onClick={()=>setCanvasView(v)}>{v}</button>)}</header>
          <div hidden={canvasView!=='个人布局'}><EventManager projectRoot={root} initialMap={maps.some(m=>m.id===canvasMap) ? canvasMap : map} onMapChange={setCanvasMap} onBack={() => show('事件编辑')} /></div>
          {canvasView!=='个人布局'&&<Explore canvas key={`${canvasMap||map}-${version}`} branches={canvasView==='事件分支'} root={root} map={canvasMap||map} maps={maps} recent={!canvasMap||map===canvasMap?recent:0} page={page} visit={(m,e,p)=>{setCanvasMap(m);setMap(m);setRecent(e);setPage(p)}} atlas={atlas} error={atlasError} retry={()=>bump(n=>n+1)} open={open} layout={()=>setCanvasView('个人布局')}/>}
        </section>}
        {tab === "工程概览" && <Dashboard key={draftView} onProject={change} guide={{root,maps,atlas,error:atlasError,visit,open,draftRequest:draftView}} />}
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
      <dialog ref={finder} className="star-dialog" aria-label="全局搜索" onClose={() => {search('');setCategory('全部')}}>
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
        <div className="search-filters">{['全部','事件与对白','变量','地图'].map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div>
        {['全部','事件与对白'].includes(category)&&<>
        {message && <p className="p-2 text-sm" role="status">{message}</p>}
        {!!results?.skipped?.length && <p role="alert">部分地图无法读取：{results.skipped.join('、')}</p>}
        {results?.hits?.map((hit, i) => <button key={i} className="star-row flex-col !items-start !gap-1" onClick={()=>{visit(hit.mapId,hit.eventId,hit.page);void open(hit.mapId,hit.eventId,hit.page,hit.line)}}>
          {faces.has(`${hit.mapId}/${hit.eventId}/${hit.page}`)&&<Portrait root={root} name={String(faces.get(`${hit.mapId}/${hit.eventId}/${hit.page}`)?.[0])} index={Number(faces.get(`${hit.mapId}/${hit.eventId}/${hit.page}`)?.[1])}/>}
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
        </>}
        {['全部','变量'].includes(category)&&vars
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
        {['全部','地图'].includes(category)&&maps
          .filter((m) => matches(`${m.id} ${m.name}`))
          .slice(0, 30)
          .map((m) => (
            <button
              className="star-row"
              key={"m" + m.id}
              onClick={() => {
                finder.current?.close();
                visit(m.id,0,0);
              }}
            >
              <strong>{m.name}</strong>地图
            </button>
          ))}
      </dialog>
    </>
  );
}

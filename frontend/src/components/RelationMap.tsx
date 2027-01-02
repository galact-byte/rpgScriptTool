import { useEffect, useMemo, useRef, useState } from "react";
import {
  forceSimulation,
  forceManyBody,
  forceCollide,
  forceLink,
  forceCenter,
  type SimulationNodeDatum,
} from "d3-force";
import type { VariableCall } from "../../bindings/rpgScriptTool/internal/model/models";
import type { ReactNode } from 'react';

type Dot = SimulationNodeDatum & { id: string; title: string; call?: VariableCall; count: number };
export const sourceTitle = (c: VariableCall) =>
  c.sourceType === "map"
    ? `${c.mapName || "地图 " + c.mapId} · ${c.eventName || "#" + c.eventId}`
    : c.sourceType === "common"
      ? `公共事件 · ${c.eventName || c.eventId}`
      : c.filePath;
export const action: Record<string, string> = {
  script_set: "赋值",
  script_get: "读取",
  script_add: "增加",
  condition: "条件判断",
  te_switch: "TE 判断",
};
import { readView, writeView } from '../hooks/useWorkspaceValue';

const relationKey=(c:VariableCall)=>JSON.stringify([c.sourceType,c.mapId,c.eventId,c.filePath]);
export function RelationMap({
  projectRoot, calls: all, scope, page, controls,
  focus,
  choose,
  jump,
}: {
  projectRoot: string;
  calls: VariableCall[];
  scope: string;
  page: number;
  controls: ReactNode;
  focus: string;
  choose: (v: string) => void;
  jump: (call: VariableCall) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [label, setLabel] = useState('');
  const [map,filterMap]=useState(0);
  const maps=useMemo(()=>new Map(all.filter(c=>c.sourceType==='map').map(c=>[c.mapId,c.mapName])),[all]);
  const [mode,modeTo]=useState('全部');
  const [depth,depthTo]=useState('本页全图');
  const [term,search]=useState('');
  const [list,toggle]=useState(false);
  const visible=useMemo(()=>{
    const q=term.trim().toLowerCase();
    const matches=all.filter(c=>(!map||c.sourceType==='map'&&c.mapId===map)&&(!focus||c.variable===focus)&&(!q||`${sourceTitle(c)} ${c.variable}`.toLowerCase().includes(q))&&(mode==='全部'||(mode==='判断'?['condition','te_switch']:['script_set','script_add']).includes(c.kind)));
    if(!matches.length||depth==='本页全图')return matches;
    const pivot=matches[0].variable;
    const first=matches.filter(c=>c.variable===pivot);
    if(depth==='一跳')return first;
    const neighbors=new Set(first.map(relationKey));
    return matches.filter(c=>neighbors.has(relationKey(c)));
  },[all,term,mode,depth,focus,map]);
  const graph = useMemo(() => {
    const dots = new Map<string, Dot>();
    function dot(id: string, title: string, call?: VariableCall) {
      const d = dots.get(id) || { id, title, call, count: 0 };
      dots.set(id, d);
      d.count++;
      return d;
    }
    const edges = new Map<string,{source:Dot;target:Dot;count:number}>();
    for (const c of visible) {
      const variable=dot('v:'+c.variable,c.variable);
      const event=dot(relationKey(c),sourceTitle(c),c);
      const write=['script_set','script_add'].includes(c.kind);
      const [source,target]=write?[event,variable]:[variable,event];
      const key=JSON.stringify([source.id,target.id]);
      const edge=edges.get(key);
      if(edge) edge.count++;
      else edges.set(key,{source,target,count:1});
    }
    return {nodes:[...dots.values()],links:[...edges.values()]};
  }, [visible]);
  const reset = useRef(() => {});
  useEffect(() => {
    const el = svg.current;
    if (!el || !graph.nodes.length) return;
    const root = el.querySelector("g")!;
    const dots = Array.from(root.querySelectorAll<SVGGElement>("[data-node]"));
    const lines = Array.from(root.querySelectorAll("line"));
    let x = 0,
      y = 0,
      z = 1;
    const transform = () => {
      root.setAttribute(
        "transform",
        `translate(${x + el.clientWidth / 2} ${y + el.clientHeight / 2}) scale(${z})`,
      );
      root.classList.toggle("far", z < 0.45);
    };
    let autoFit = true;
    const fit = () => {
      if (!autoFit) return;
      const xs = graph.nodes.map(n => n.x ?? 0), ys = graph.nodes.map(n => n.y ?? 0);
      const left = Math.min(...xs), right = Math.max(...xs);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      // 工具栏下方留出节点和标签空间，按布局实际边界取景。
      z = Math.max(0.06, Math.min(1, (el.clientWidth - 32) / (right - left + 200),
        (el.clientHeight - 96) / (bottom - top + 100)));
      x = -(left + right) * z / 2;
      y = 28 - (top + bottom) * z / 2;
      transform();
    };
    const resize = new ResizeObserver(() => autoFit ? fit() : transform());
    resize.observe(el);
    const draw = () => {
      fit();
      // 在图坐标中估算文字占位，避免每帧读取 SVG 布局触发回流。
      const occupied: { x: number; y: number; half: number }[] = [];
      graph.nodes.forEach((n, i) => {
        const x = n.x ?? 0, y = n.y ?? 0;
        dots[i].setAttribute('transform', `translate(${x} ${y})`);
        const half = Math.min(12, n.title.length) * 7 + 5;
        const overlaps = occupied.some(b => Math.abs(y - b.y) < 24 && Math.abs(x - b.x) < half + b.half);
        dots[i].classList.toggle('crowded', overlaps);
        if (!overlaps) occupied.push({ x, y, half });
      });
      graph.links.forEach(({ source: a, target: b }, i) => {
        const line = lines[i];
        line.setAttribute("x1", String(a.x));
        line.setAttribute("y1", String(a.y));
        line.setAttribute("x2", String(b.x));
        line.setAttribute("y2", String(b.y));
      });
    };
    const sim = forceSimulation(graph.nodes)
      .force("center", forceCenter())
      .force("charge", forceManyBody().strength(-550).distanceMax(440))
      .force("avoid", forceCollide<Dot>().radius(n => Math.max(56, Math.min(105, n.title.length * 7 + 12))))
      .force("links", forceLink<Dot, (typeof graph.links)[number]>(graph.links).distance(160))
      .on("tick", draw);
    const key = 'star.graph.v1:' + JSON.stringify([projectRoot,focus,scope,page,...(map||term||mode!=='全部'||depth!=='本页全图'?[map,term,mode,depth]:[])]);
    const save = () => writeView(key, autoFit ? null : [x,y,z]);
    let timer: number | undefined;
    const schedule = () => { clearTimeout(timer); timer = window.setTimeout(save,180); };
    reset.current = () => {
      autoFit = true;
      fit();
      schedule();
    };
    const saved = readView(key);
    if (Array.isArray(saved) && saved.length===3 && saved.every(Number.isFinite) && saved[2]>=0.06 && saved[2]<=4) {
      autoFit = false;
      [x,y,z] = saved;
      transform();
    } else reset.current();
    let frame = 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      sim.stop();
      let remaining = 40;
      const settle = () => {
        sim.tick(2);
        remaining -= 2;
        if (remaining) frame = requestAnimationFrame(settle);
        else draw();
      };
      frame = requestAnimationFrame(settle);
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      autoFit = false;
      const r = el.getBoundingClientRect(),
        a = e.clientX - r.left - r.width / 2,
        b = e.clientY - r.top - r.height / 2;
      const scale = Math.max(0.06, Math.min(4, z * Math.exp(-e.deltaY * 0.0015)));
      x = a - ((a - x) * scale) / z;
      y = b - ((b - y) * scale) / z;
      z = scale;
      transform();
      schedule();
    };
    let drag: { node?: Dot; px: number; py: number; moved: boolean } | undefined;
    el.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const target = (e.target as Element).closest("[data-node]");
      drag = {
        node: target ? graph.nodes[Number(target.getAttribute("data-node"))] : undefined,
        px: e.clientX,
        py: e.clientY,
        moved: false,
      };
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.px,
        dy = e.clientY - drag.py;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      autoFit = false;
      drag.moved = true;
      drag.px = e.clientX;
      drag.py = e.clientY;
      const n = drag.node;
      if (n) {
        n.fx = (n.fx ?? n.x ?? 0) + dx / z;
        n.fy = (n.fy ?? n.y ?? 0) + dy / z;
        sim.alphaTarget(0.18).restart();
      } else {
        x += dx;
        y += dy;
        transform();
        schedule();
      }
    };
    el.onpointerup = el.onpointercancel = (e) => {
      const n = drag?.node;
      if (n) {
        n.fx = n.fy = null;
        sim.alphaTarget(0);
        if (!drag?.moved && e.type === "pointerup") activate(n);
      }
      drag = undefined;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      clearTimeout(timer);
      save();
      cancelAnimationFrame(frame);
      resize.disconnect();
      sim.stop();
      el.onpointerdown = el.onpointermove = el.onpointerup = el.onpointercancel = null;
      el.removeEventListener("wheel", wheel);
    };
  }, [graph,projectRoot,focus,scope,page,mode,term,depth,map]);
  function highlight(node?: Dot) {
    const el=svg.current;
    if (!el) return;
    setLabel(node?.title ?? '');
    const near=new Set([node]);
    el.querySelectorAll('line').forEach((line,i)=>{
      const {source,target}=graph.links[i];
      const active=source===node || target===node;
      if(active){near.add(source);near.add(target)}
      line.classList.toggle('dim',!!node&&!active);
      line.classList.toggle('linked',active);
    });
    el.querySelectorAll('[data-node]').forEach((dot,i)=>dot.classList.toggle('dim',!!node&&!near.has(graph.nodes[i])));
  }
  const activate = (n: Dot) => (n.call ? jump(n.call) : choose(n.title));
  return (
    <section className="star-graph connection-chart">
      <div className="star-tools">
        <h1>关系脉络</h1>{controls}
        {!!maps.size&&<select aria-label="筛选地图" value={map} onChange={e=>filterMap(Number(e.target.value))}><option value="0">全部地图</option>{[...maps].map(([id,name])=><option key={id} value={id}>{name||id}</option>)}</select>}
        <select aria-label="关系类型" value={mode} onChange={e=>modeTo(e.target.value)}>{['全部','判断','写入'].map(v=><option key={v}>{v}</option>)}</select>
        <select aria-label="从首个匹配变量展开" value={depth} onChange={e=>depthTo(e.target.value)}>{['本页全图','一跳','两跳'].map(v=><option key={v}>{v}</option>)}</select>
        <input className="relation-query" placeholder="找地点或变量" value={term} onChange={e=>search(e.target.value)}/>
        <button aria-pressed={list} onClick={()=>toggle(!list)}>关系列表 · {visible.length}</button>
        {!!graph.nodes.length && <button onClick={() => reset.current()}>复位</button>}
      </div>
      {list&&<aside className="relation-panel">{visible.map((c,i)=><button key={i} onClick={()=>jump(c)}><strong>{c.variable} · {action[c.kind]||c.kind}</strong><br/>{sourceTitle(c)} · 第 {c.lineNo} 行</button>)}{!visible.length&&'没有符合条件的关系'}</aside>}
      <aside className="graph-inspector">
        <small>当前视图 · {visible.length} 处引用</small>
        {(term||map!==0||mode!=='全部'||depth!=='本页全图')&&<button className="clear-filter" onClick={()=>{search('');filterMap(0);modeTo('全部');depthTo('本页全图')}}>清除筛选</button>}
        <h2>{focus||visible[0]?.variable||'暂无关系'}</h2>
        <p>按同一变量的写入、判断与读取整理，不代表必然触发。</p>
        {visible[0]&&<button className="primary-link" onClick={()=>jump(visible[0])}>查看引用位置</button>}
        {['写入','判断','读取'].map((kind,i)=>{
          const rows=visible.filter(c=>(['script_set','script_add'].includes(c.kind)?0:['condition','te_switch'].includes(c.kind)?1:2)===i);
          return rows.length?<section key={kind}><h3>{kind} · {rows.length}</h3>{rows.slice(0,8).map((c,j)=><button key={j} onClick={()=>jump(c)}>{sourceTitle(c)}<small>{c.variable} · {action[c.kind]||c.kind} {c.value}</small></button>)}{rows.length>8&&<button onClick={()=>toggle(true)}>查看全部关系</button>}</section>:null;
        })}
      </aside>
      {label && <output className="relation-label">{label}</output>}
      {!graph.nodes.length && <p>{all.length?'当前筛选下没有引用。':'没有可显示的插件变量引用，请检查扫描结果。'}</p>}
      <svg ref={svg} aria-label="变量与来源关系图">
        <g>
          {graph.links.map(({count,source,target}) => (
            <line className={source.call?'relation-write':'relation-read'} key={JSON.stringify([source.id,target.id])} data-count={count} style={{strokeWidth:1.4+Math.min(4,Math.log2(count))}}>
              <title>{source.title} · {target.title}：{count} 次引用</title>
            </line>
          ))}
          {graph.nodes.map((n, i) => (
            <g
              role="button"
              aria-label={n.title}
              tabIndex={0}
              key={n.id}
              data-node={i}
              onMouseEnter={()=>highlight(n)} onMouseLeave={()=>highlight()}
              onFocus={()=>highlight(n)} onBlur={()=>highlight()}
              className={n.call ? "source" : ""}
              onKeyDown={(e) => {
                if (e.key === "Enter") activate(n);
              }}
            >
              <title>{n.title} · 本页 {n.count} 条关系</title>
              <rect x="-72" y="-24" width="144" height="48" rx="8"/>
              <text textAnchor="middle" y={-3}>
                {n.title.length > 10 ? n.title.slice(0, 9) + '…' : n.title}
              </text>
              <text textAnchor="middle" y={15}>{n.call?'来源':'变量'} · {n.count} 处</text>
            </g>
          ))}
        </g>
      </svg>
    </section>
  );
}

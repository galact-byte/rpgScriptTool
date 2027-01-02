import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Code, GitBranch, MessageSquare, FileText, MapPinned, Pencil, Search, X } from 'lucide-react';
import type { EventDetail, MapEventTile, NamedID } from '../../../bindings/rpgScriptTool/internal/model/models';
import { EventService } from '../../../bindings/rpgScriptTool/internal/service';
import { cmdPreview } from './commandPreview';
import { cmdLabel } from './commandCatalog';
import { parameter } from './HypParameter';
import { useWorkspaceValue } from '../../hooks/useWorkspaceValue';
import { draftFrame, hasDraft, rememberPreview } from './useEventDraft';

import { describe, type Atlas } from '../../lib/journey';

type Props = {
  atlas?:Atlas;
  root: string; maps: NamedID[]; map: number; events: MapEventTile[]; recent?: number;
  select: (map: number, event?: number) => void;
  edit: (detail: EventDetail, page: number, line: number, direct: boolean) => void;
  result:(event:number,page:number)=>void;
  canvas: () => void; version: number; editing: boolean;
};

export function EventBook({ atlas, root, maps, map, events, recent, select, edit, canvas, version, editing, result }: Props) {
  const event = events.find(e => e.eventId === recent) ?? events[0];
  const id = event?.eventId;
  const picker = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState('');
  const [query, search] = useState('');
  const [raw, setRaw] = useWorkspaceValue<boolean>(root,'raw',false);
  const [page, setPage] = useState(0);
  const [line, setLine] = useState(0);
  const [disk, setDisk] = useState<EventDetail>();
  const [error, setError] = useState('');
  const [retry, refresh] = useState(0);
  const name = maps.find(m => m.id === map)?.name || `地图 ${map}`;
  useEffect(() => { search(''); }, [map,id]);
  useEffect(() => {
    if (editing) return;
    setDisk(undefined); setError('');
    if (!id) return;
    let live = true;
    EventService.GetEventDetail(map, id).then(d => {
      if (!live) return;
      const last = draftFrame(root, d);
      setDisk(d); setPage(last.page); setLine(last.line);
    }).catch(e => { if (live) setError(String(e)); });
    return () => { live = false; };
  }, [map, id, root, version, retry, editing]);
  const detail = disk?.mapId === map && disk.eventId === id ? draftFrame(root, disk).value : undefined;
  const commands = detail?.pages?.[page]?.list ?? [];
  const rows = commands.flatMap((c, i) => {
    if (!c.code) return [];
    const item = parameter(c);
    const label = item?.te ? 'TE 判断' : cmdLabel(c.code);
    const source = [355,655,108,408,401,405].includes(c.code) ? String(c.parameters?.[0] ?? '') : JSON.stringify(c.parameters);
    const readable = item?.label ?? cmdPreview(c, maps, [], null, null);
    if (!`${label} ${readable} ${source}`.toLowerCase().includes(query.trim().toLowerCase())) return [];
    return [{ i, c, label, source, text: raw ? source : readable || source }];
  });
  const effects=rows.flatMap(({i,c,text})=>{
    if (![402,403,111,411,117,121,122,125,126,201,302,605,355,108].includes(c.code))return [];
    const effect=describe({code:c.code,indent:c.indent||0,parameters:c.parameters||[]},atlas,id=>maps.find(m=>m.id===id)?.name||`地图 #${id}`);
    return effect?[{i,effect:[111,355,108].includes(c.code)?text:effect,depth:c.indent||0}]:[];
  });
  const current = rows.find(r => r.i === line) ?? rows[0];
  useEffect(() => {
    if (!disk || editing) return;
    document.querySelector('[data-preview-line][aria-current=true]')?.scrollIntoView({block:'nearest'});
  }, [disk, editing, page]);
  const match = (s: string) => s.toLowerCase().includes(filter.trim().toLowerCase());
  const mapList = maps.filter(m => match(`${m.id} ${m.name}`));
  const eventList = events.filter(e => match(`${e.eventId} ${e.name}`));
  function pick(m: number, e?: number) { picker.current?.close(); select(m,e); }
  function navigatePicker(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const input = e.currentTarget.querySelector('input');
    if (!input) return;
    const fromSearch = e.target === input;
    if (e.key === 'Enter' && fromSearch) {
      e.preventDefault();
      if (!e.repeat && filter.trim()) e.currentTarget.querySelector<HTMLButtonElement>('.star-row')?.click();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [input, ...e.currentTarget.querySelectorAll<HTMLButtonElement>('.star-row')];
    const index = items.findIndex(item => item === e.target);
    if (index < 0) return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items[(index + step + items.length) % items.length].focus();
  }
  function openPicker() { setFilter(''); picker.current?.showModal(); picker.current?.querySelector('input')?.focus(); }
  return <main className="book-desk">
    <header className="book-path">
      <button className="path-name" onClick={openPicker} aria-label="选择地图或事件" title="选择地图或事件"><MapPinned size={19}/><span>{name}</span><ChevronDown size={16}/></button>
      {event && <><i>/</i><button className="path-name" title="切换事件" onClick={openPicker}><span>{detail?.name || event.name || `事件 #${id}`}</span><ChevronDown size={16}/></button></>}
      {id && hasDraft(root,map,id) && <small>已暂存</small>}
      <button className="book-canvas" disabled={!disk} title="查看工程中已保存的事件结果" onClick={()=>disk&&result(disk.eventId,page)}>看结果</button>
      <button className="book-canvas" onClick={canvas}>事件画布<ChevronRight size={16}/></button>
    </header>
    <section className="book-sheet event-reader">
      <div className="book-controls">
        <strong>第 {page+1} 页</strong>
        <button className="book-primary" disabled={!detail} onClick={() => disk && edit(disk,page,current?.i ?? 0,false)}><Pencil size={15}/>编辑事件</button>
        <label><Search size={16}/><input placeholder="在事件中查找" value={query} onChange={e=>search(e.target.value)}/></label>
        <small>{rows.length} 条</small>
        <div className="book-switch">{['易读','原文'].map((s,i)=><button key={s} aria-pressed={raw === !!i} onClick={()=>setRaw(!!i)}>{s}</button>)}</div>
      </div>
      {(detail?.pages?.length ?? 0)>1 && <div className="book-pages">{detail!.pages!.map((_,i)=><button key={i} aria-pressed={page===i} onClick={()=>{setPage(i);setLine(0);search('');if(disk)rememberPreview(root,disk,i,0)}}>第 {i+1} 页</button>)}</div>}
      <div className="book-lines" key={`${map}:${id}:${page}`}>
        {error ? <p role="alert">{error}<button onClick={()=>refresh(n=>n+1)}>重新读取</button></p> : !event ? <p>当前地图没有事件。<button onClick={openPicker}>切换地图</button></p> : !detail ? <p>读取事件中…</p> : !rows.length && <p>{query ? '本页没有匹配的指令。' : '本页还没有指令。'}</p>}
        {!raw&&!query&&effects.length>0&&<details open className="script-outline"><summary>选项、条件与可能结果 · {effects.length} 处</summary>
          <div>{effects.map(({i,effect,depth})=><button key={i} style={{paddingLeft:12+Math.min(depth,5)*14}} onClick={()=>{setLine(i);document.querySelector(`[data-preview-line="${i}"]`)?.scrollIntoView({block:'nearest'})}}><small>第 {i+1} 行</small>{effect}</button>)}</div>
        </details>}
        {rows.map(({i,c,label,text})=><div key={i} data-preview-line={i} className="book-line" aria-current={current?.i===i}>
          <button className="book-command" onClick={()=>{setLine(i);if(disk)rememberPreview(root,disk,page,i)}} onDoubleClick={()=>disk && edit(disk,page,i,c.code!==505)} onKeyDown={e=>{if(e.key==='Enter' && disk)edit(disk,page,i,c.code!==505)}}>
            <small>{String(i+1).padStart(2,'0')}</small><b data-code={c.code} style={{paddingLeft:Math.min(5,c.indent||0)*10}}>{c.code===111?<GitBranch size={15}/>:c.code===355||c.code===655?<Code size={15}/>:c.code===108||c.code===408?<FileText size={15}/>:<MessageSquare size={15}/>}{label}</b><span>{text}</span>
          </button>
          {current?.i===i && <button className="book-edit" onClick={()=>disk && edit(disk,page,i,c.code!==505)}>编辑</button>}
        </div>)}
      </div>
      {current && <footer><Code size={16}/><span>第 {current.i+1} 行</span><details key={current.i}><summary>原始参数</summary><code>{current.source}</code></details><small>双击或 Enter 编辑</small></footer>}
    </section>
    <dialog ref={picker} onKeyDown={navigatePicker} className="star-dialog book-picker" aria-label="地图与事件">
      <header><Search size={18}/><input placeholder="搜索地图或事件" value={filter} onChange={e=>setFilter(e.target.value)}/><button aria-label="关闭" onClick={()=>picker.current?.close()}><X size={18}/></button></header>
      {!mapList.length && !eventList.length && <p>没有匹配的地图或事件</p>}
      <div className="book-columns"><section><h3>地图</h3>{mapList.map(m=><button key={m.id} className="star-row" aria-current={m.id===map} onClick={()=>pick(m.id)}><small>#{m.id}</small><strong>{m.name || '未命名地图'}</strong></button>)}</section>
      <section><h3>{name} · 事件</h3>{eventList.map(e=><button key={e.eventId} className="star-row" aria-current={e.eventId===id} onClick={()=>pick(map,e.eventId)}><small>#{e.eventId}</small><strong>{e.name || '未命名事件'}</strong><small>{hasDraft(root,map,e.eventId)?'已暂存':`${e.x}, ${e.y}`}</small></button>)}</section></div>
    </dialog>
  </main>;
}

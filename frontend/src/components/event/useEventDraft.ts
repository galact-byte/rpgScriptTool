import { readView, writeView } from '../../hooks/useWorkspaceValue';
import {useEffect,useRef,useState} from 'react';
import type {EventDetail} from '../../../bindings/rpgScriptTool/internal/model/models';

type Frame={value:EventDetail;page:number;line:number};
type History={past:Frame[];future:Frame[]};
type Stash=History & {current:Frame;baseline:EventDetail};
const stashes=new Map<string,Stash>();
function position(key: string): [number,number] | undefined {
  const value = readView('star.line.v1:' + key);
  if (Array.isArray(value) && value.length === 2 && value.every(n => Number.isSafeInteger(n) && n >= 0)) return [value[0],value[1]];
}
const eventKey=(root:string,d:EventDetail)=>JSON.stringify([root,d.mapId,d.eventId]);
const storageKey = (key:string) => `star.event.v1:${key}`;
const unreadable = new Set<string>();
function readDraft(key:string): Stash | undefined {
  if (stashes.has(key)) return stashes.get(key);
  try {
    const raw = localStorage.getItem(storageKey(key));
    if (raw === null) { unreadable.delete(key); return; }
    const data: Stash = JSON.parse(raw);
    const [root] = JSON.parse(key);
    const valid = (d:EventDetail) => d && eventKey(root,d) === key && !!d.revision &&
      Array.isArray(d.pages) && d.pages.length > 0 && d.pages.every(p => p.conditions && Array.isArray(p.list) &&
        p.list.every(c => Number.isInteger(c.code) && (c.parameters === null || Array.isArray(c.parameters))));
    const frame = (f:Frame) => valid(f.value) && f.value.revision === data.baseline.revision &&
      Number.isInteger(f.page) && Number.isInteger(f.line);
    if (!valid(data.baseline) || !frame(data.current) || ![data.past,data.future].every(a => Array.isArray(a) && a.length <= 50 && a.every(frame))) throw Error('草稿数据无效');
    unreadable.delete(key);
    stashes.set(key,data);
    return data;
  } catch {
    unreadable.add(key);
  }
}
export function hasDraft(root:string,mapId:number,eventId:number){return !!readDraft(JSON.stringify([root,mapId,eventId]))}
export function rememberPreview(root: string, disk: EventDetail, page: number, line: number) {
  writeView('star.line.v1:' + eventKey(root, disk), [page, line]);
}
export function draftFrame(root: string, disk: EventDetail): Frame {
  const key = eventKey(root, disk);
  const saved = readDraft(key);
  const value = saved?.current.value ?? disk;
  const [page, line] = position(key) ?? [saved?.current.page ?? 0, saved?.current.line ?? 0];
  if (!value.pages?.[page]) return {value, page: 0, line: 0};
  return {value, page, line: value.pages[page].list?.[line] ? line : 0};
}
function clear(key:string){
  if (!stashes.has(key)) return true;
  try { localStorage.removeItem(storageKey(key)); stashes.delete(key); return true; }
  catch { return false; }
}

export function useEventDraft(root:string, open:boolean){
 const activeKey=useRef('');
 const changed=useRef(false);
 const [autoStatus,setAutoStatus]=useState('');
 const [draft,replace]=useState<EventDetail|null>(null);
 const [baseline,setBaseline]=useState<EventDetail|null>(null);
 const [pageIdx,setPageIdx]=useState(0);
 const [cmdIdx,setCmdIdx]=useState(0);
 const stack=useRef<History>({past:[],future:[]});
 const current=():Frame=>({value:draft!,page:pageIdx,line:cmdIdx});
 function restore({value,page,line}:Frame){
  const p=value.pages?.[page]?page:0;
  const i=value.pages?.[p]?.list?.[line]?line:0;
  replace(value);setPageIdx(p);setCmdIdx(i);
  requestAnimationFrame(()=>document.querySelector(`[data-command-line="${i}"]`)?.scrollIntoView({block:'nearest'}));
 }
 function begin(d:EventDetail,page?:number,line?:number){
  const key=eventKey(root,d),saved=readDraft(key);
  activeKey.current=key;
  changed.current=false;
  setAutoStatus(saved?'已暂存':'');
  const last = draftFrame(root,d);
  stack.current={past:saved?.past.slice()??[],future:saved?.future.slice()??[]};
  setBaseline(saved?.baseline??d);
  restore({...last,page:page??last.page,line:line??last.line});
  if (unreadable.has(key)) return '本地草稿无法读取，已保留原记录。当前显示工程内容，暂时不能暂存。';
  if (saved && saved.baseline.revision!==d.revision) return '工程事件已更新，已保留旧草稿。放弃草稿并重新打开可查看磁盘版本。';
 }
 function setDraft(next:EventDetail){
  if(draft){stack.current.past=[...stack.current.past.slice(-49),current()];stack.current.future=[]}
  changed.current=true;
  replace(next);
 }
 function move(direction:'past'|'future'){
  const frame=stack.current[direction].pop();if(!frame||!draft)return;
  changed.current=true;
  stack.current[direction==='past'?'future':'past'].push(current());restore(frame);
 }
 function persist(stash:boolean){
  if(!draft||!baseline)return;
  const key=eventKey(root,draft);rememberPreview(root,draft,pageIdx,cmdIdx);
  if (!stash) return clear(key);
  if (unreadable.has(key)) return false;
  const record = {past:stack.current.past.slice(),future:stack.current.future.slice(),current:current(),baseline};
  try {
    localStorage.setItem(storageKey(key),JSON.stringify(record));
    stashes.set(key,record);
    return true;
  } catch { return false; }
 }
 function finish(stash=false){
  const ok=persist(stash);
  if(ok){changed.current=false;setAutoStatus('')}
  return ok;
 }
 useEffect(()=>{
  if(!open || !root || !draft || !baseline || !changed.current)return;
  const key=eventKey(root,draft);
  const flush=()=>{
   if(!changed.current || activeKey.current!==key)return;
   const dirty=JSON.stringify(draft)!==JSON.stringify(baseline);
   const ok=persist(dirty);
   if(ok)changed.current=false;
   setAutoStatus(ok?(dirty?'已暂存':''):'自动暂存失败');
  };
  setAutoStatus('暂存中…');
  const timer=window.setTimeout(flush,600);
  window.addEventListener('pagehide',flush);
  return ()=>{window.clearTimeout(timer);window.removeEventListener('pagehide',flush)};
 },[root,open,draft,baseline]);
 function saved(d:EventDetail){const cleared=finish();stack.current={past:[],future:[]};setBaseline(d);restore({value:d,page:pageIdx,line:cmdIdx});return cleared}
 return {autoStatus,draft,baseline,setDraft,pageIdx,setPageIdx,cmdIdx,setCmdIdx,begin,finish,saved,move,canUndo:!!stack.current.past.length,canRedo:!!stack.current.future.length};
}

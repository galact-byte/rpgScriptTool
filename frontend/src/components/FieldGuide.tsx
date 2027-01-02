import {useMemo,useState} from 'react';
import {hasDraft} from './event/useEventDraft';
import {type Atlas,type Link} from '../lib/journey';
import {Portrait} from '../pages/Explore';

type Props={draftRequest?:number;root:string;maps:{id:number;name:string}[];atlas?:Atlas;error:string;visit:(map:number,event:number,page:number)=>void;open:(map:number,event:number)=>void;settings:()=>void};
function readPreferences():number[]{
 try{const v=JSON.parse(localStorage.getItem('star.reading')||'null');if(Array.isArray(v)&&v.length===2&&v.every(i=>[0,1,2].includes(i)))return v}catch{/* 本机存储不可用时使用默认值 */}
 return [1,1];
}
function applyReading(v:number[]){
 document.documentElement.style.setProperty('--reader-size',`${[13,14.5,17][v[0]]}px`);
 document.documentElement.style.setProperty('--reader-leading',String([1.4,1.64,1.95][v[1]]));
}
applyReading(readPreferences());
export function listDrafts(root:string){
 const list:{m:number;e:number}[]=[];
 try {
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith('star.event.v1:'))continue;
   try {
    const [path,m,e]=JSON.parse(key.slice('star.event.v1:'.length));
    if(path===root&&hasDraft(root,m,e))list.push({m,e});
   }catch{continue}
  }
 }catch{return null}
 return list;
}
export function FieldGuide({root,maps,atlas,error,visit,open,settings,draftRequest}:Props){
 const [reading,setReading]=useState(readPreferences),[warning,setWarning]=useState(false);
 const [view,change]=useState(draftRequest?'快照与草稿':'人物与地点'),[q,query]=useState(''),[limit,more]=useState(36);
 const places=useMemo(()=>new Map(maps.map(m=>[m.id,m.name])),[maps]);
 const rows=useMemo(()=>{
  const seen=new Set<string>();const result:{link:Link;title:string;location:string}[]=[];
  for(const link of atlas?.links??[]){
   if(!link.Map)continue;
   const p=link.parameters;
   const title=link.code===201&&p[0]===0?`前往 ${places.get(Number(p[1]))||`地图 #${p[1]}`}`:link.code===101?String(p[4]||p[0]&&`${p[0]} · 头像 ${Number(p[1])+1}`||''):'';
   const location=`${places.get(link.Map)||link.Map} · ${link.Name||link.Event} · 第 ${link.Page+1} 页`;
   const key=JSON.stringify([link.Map,link.Event,link.Page,title]);
   if(!title||seen.has(key)||!`${title} ${location}`.toLowerCase().includes(q.trim().toLowerCase()))continue;
   seen.add(key);result.push({title,location,link});
  }return result;
 },[atlas,q,places]);
 const drafts=useMemo(()=>view==='快照与草稿'?listDrafts(root):[],[view,root]);
 return <section className="field-guide"><header><div className="book-switch">{['人物与地点','快照与草稿'].map(t=><button key={t} aria-pressed={view===t} onClick={()=>change(t)}>{t}</button>)}<button aria-pressed={view==='阅读设置'} onClick={()=>change('阅读设置')}>阅读设置</button></div></header>
 {view==='阅读设置'?<div className="reader-preferences">{['字号','行距'].map((name,i)=><label key={name}>{name}{['小','标准','大'].map((size,n)=><button key={size} aria-pressed={reading[i]===n} onClick={()=>{const next=[...reading];next[i]=n;setReading(next);applyReading(next);try{localStorage.setItem('star.reading',JSON.stringify(next))}catch{setWarning(true)}}}>{size}</button>)}</label>)}{warning&&<p>当前设置仅本次生效，无法写入本机。</p>}<button onClick={settings}>工程设置与快照</button></div>:<>
 {view==='人物与地点'?<><input placeholder="找人物或传送地点" value={q} onChange={e=>{query(e.target.value);more(36)}}/><p>按对白署名、头像与固定传送目的地整理。同一头像不一定是同一角色。</p>
 <div>{rows.slice(0,limit).map(({link:l,title,location},i)=><button key={i} onClick={()=>visit(l.Map,l.Event,l.Page)}>{l.code===101&&<Portrait root={root} name={String(l.parameters[0]||'')} index={Number(l.parameters[1])}/>}<span>{title}<small>{location}</small></span></button>)}</div>
 {!rows.length&&(error||(!atlas?'正在寻找人物与地点…':<>没有匹配的出场或传送记录。{q&&<button className="clear-filter" onClick={()=>query('')}>清除筛选</button>}</>))}{rows.length>limit&&<button onClick={()=>more(limit+36)}>显示更多</button>}</>:<><button onClick={settings}>管理工程快照</button><p>本机暂存的草稿，尚未写入工程。工程快照可在设置中查看与恢复。</p>{drafts===null?'无法读取本机草稿':!drafts.length?'没有已暂存的草稿':drafts.map(({m,e})=><button key={`${m}/${e}`} onClick={()=>open(m,e)}>{places.get(m)||m} · 事件 #{e}</button>)}</>}
 </>}
 </section>;
}

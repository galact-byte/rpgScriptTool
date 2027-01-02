import {useEffect,useRef,useState} from 'react';
import {describe,itemName,label,picture,readScene,renderTerrain,type Atlas,type Scene,type MapEvent,type Link} from '../lib/journey';
import './explore.css';

type Props={canvas?:boolean;branches?:boolean;root:string;map:number;recent:number;page:number;maps:{id:number;name:string}[];atlas?:Atlas;error:string;visit:(m:number,e:number,p:number)=>void;open:(m:number,e:number,p:number,l:number)=>void;layout:()=>void;retry:()=>void};
function CallTrace({id,seen,atlas,place}:{id:number;seen:number[];atlas?:Atlas;place:(n:number)=>string}) {
 const [expanded,setExpanded]=useState(false);
 if(seen.includes(id)||seen.length>=5)return <small>循环或层级过深，停止展开</small>;
 const links=atlas?.links??[];
 const name=links.find(l=>!l.Map&&l.Event===id)?.Name;
 const hits=expanded?links.filter(l=>!l.Map&&l.Event===id):[];
 return <details onToggle={e=>setExpanded(e.currentTarget.open)}>
  <summary>公共事件 #{id} · {name||'查看关联'}</summary>
  {expanded&&!hits.length&&'无已索引的关联指令'}
  {hits.map(l=><div key={l.Line}>{describe(l,atlas,place)}
   {l.code===117&&<CallTrace id={Number(l.parameters[0])} seen={[...seen,id]} atlas={atlas} place={place}/>}
  </div>)}
 </details>;
}
export function Portrait({root,name,index}:{root:string;name:string;index:number}){
 const [src,set]=useState('');useEffect(()=>{let active=true;set('');picture(root,'faces',name).then(s=>{if(active)set(s)});return()=>{active=false}},[root,name]);
 return src?<span className="face-crop" style={{backgroundImage:`url(${src})`,backgroundPosition:`${index%4*100/3}% ${index>=4?100:0}%`}}/>:null;
}
export function Terrain({root,m}:{root:string;m:Scene}){
 const canvas=useRef<HTMLCanvasElement>(null);const [warning,warn]=useState('');
 useEffect(()=>{let active=true;renderTerrain(canvas.current!,root,m,()=>active).then(msg=>{if(active)warn(msg)}).catch(()=>{if(active)warn('地图素材异常，显示坐标示意图')});return()=>{active=false}},[root,m]);
 return <><canvas ref={canvas} aria-label="地点地形"/>{warning&&<small className="terrain-warning">{warning}</small>}</>;
}
function EventSprite({root,event}:{root:string;event:MapEvent}){
 const image=event.pages.find(p=>p?.image?.characterName)?.image;
 const name=image?.characterName||'';
 const [src,setSrc]=useState('');
 useEffect(()=>{let live=true;setSrc('');if(name)picture(root,'characters',name).then(s=>{if(live)setSrc(s)});return()=>{live=false}},[root,name]);
 if(!src)return <small>{event.id}</small>;
 const single=/^!?\$/.test(name),i=single?0:image?.characterIndex||0;
 return <span className="event-sprite" style={{backgroundImage:`url(${src})`,backgroundSize:single?'300% 400%':'1200% 800%',backgroundPosition:single?'50% 0':`${(i%4*3+1)*100/11}% ${Math.floor(i/4)*400/7}%`}}/>;
}
export function Explore(props:Props){
 const {root,map,maps,visit,recent,atlas,open}=props;
 const [m,set]=useState<Scene>(),[failed,fail]=useState(''),[q,query]=useState(''),[filter,search]=useState(''),[hide,toggle]=useState(false),[large,expand]=useState(false),[zoom,scale]=useState(1),[near,group]=useState<number[]>([]),[hover,light]=useState(0),[size,measure]=useState([0,0]);
 const box=useRef<HTMLDivElement>(null),picker=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(!map)return;let live=true;readScene(root,map).then(data=>{if(live)set(data)}).catch(e=>{if(live)fail(String(e))});return()=>{live=false}},[root,map]);
 useEffect(()=>{if(!m||!box.current)return;const observer=new ResizeObserver(([e])=>measure([e.contentRect.width,e.contentRect.height]));observer.observe(box.current);return()=>observer.disconnect()},[m,props.branches]);
 useEffect(()=>{if(!large)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){expand(false);scale(1)}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[large]);
 const place=(n:number)=>maps.find(t=>t.id===n)?.name||`地图 #${n}`;
 const locations=<div className="journey-picker"><input placeholder="找地点" aria-label="找地点" value={q} onChange={e=>query(e.target.value)} onFocus={()=>query(' ')}/>{q&&<div className="journey-places">{maps.filter(t=>`${t.id} ${t.name}`.toLowerCase().includes(q.trim().toLowerCase())).map(t=><button key={t.id} onClick={()=>{query('');visit(t.id,0,0)}}>{t.name} · {t.id}</button>)}<button onClick={()=>query('')}>收起</button></div>}</div>;
 if(!m)return <main className="journey-loading">{locations}{failed?<><p>地图读取失败：{failed}</p><button onClick={props.retry}>重试</button></>:map?'正在读取地图…':'当前没有可浏览的地图'}</main>;
 const all=(m.events||[]).filter((e):e is MapEvent=>!!e&&Number.isInteger(e.id)&&Array.isArray(e.pages));
 const has=(e:MapEvent)=>e.pages.some(p=>p?.list?.some(c=>c?.code>0));
 const rows=all.filter(e=>(!hide||has(e))&&`${e.id} ${label(e,place)}`.toLowerCase().includes(filter.trim().toLowerCase()));
 const active=rows.find(e=>e.id===recent)||(props.branches&&rows.find(has))||rows[0];const page=active?.pages[props.page]?props.page:0;
 const pg=active?.pages[page],commands=pg?.list||[];
 const lines=commands.map((c,i)=>({i,c,text:describe(c,atlas,place)||(c.code===101&&c.parameters[0]?'对白':'')})).filter(l=>l.text);
 const choose=(id:number)=>{picker.current?.close();visit(map,id,0);expand(false);scale(1)};
 const unit=m.width&&m.height?Math.max(0,Math.min(size[0]/m.width,size[1]/m.height))*zoom:0;
 const point=(e:MapEvent)=>{const nearby=rows.filter(v=>Math.hypot(e.x-v.x,e.y-v.y)*unit<27);if(nearby.length<=1)choose(e.id);else{group(nearby.map(v=>v.id));picker.current?.showModal()}};
 const needs=new Set<number>();if(pg?.conditions?.itemValid)needs.add(pg.conditions.itemId);for(const c of commands)if(c.code===111&&c.parameters[0]===8)needs.add(Number(c.parameters[1]));
 const links=atlas?.links||[];
 const source=(l:Link)=>`${l.Map?place(l.Map):'公共事件'} · ${l.Name||l.Event} · 第 ${l.Line+1} 行`;
 const trace=(id:number)=><CallTrace key={`${active?.id}/${page}/${id}`} id={id} atlas={atlas} seen={[]} place={place}/>;
 const list=(e:MapEvent)=><button key={e.id} aria-pressed={active?.id===e.id} onMouseEnter={()=>light(e.id)} onMouseLeave={()=>light(0)} onClick={()=>choose(e.id)}><EventSprite root={root} event={e}/>{label(e,place)}</button>;
 return <main className="journey"><section className="journey-left"><header><h1>{place(map)}</h1>{locations}{props.canvas?<input placeholder="找事件" value={filter} onChange={e=>search(e.target.value)}/>:<button onClick={props.layout}>事件布局</button>}</header>
 <div className="journey-body">{props.branches?<section className="branch-board"><h3>按指令顺序查看分支</h3><select aria-label="选择分支事件" value={active?.id??''} onChange={e=>choose(Number(e.target.value))}>{rows.map(e=><option key={e.id} value={e.id}>#{e.id} · {label(e,place)}{has(e)?'':'（无指令）'}</option>)}</select>{!lines.length&&<p>{!rows.length?'没有匹配的事件，请调整搜索条件。':commands.some(c=>c.code>0)?'本页指令暂不支持分支解析，可查看原指令。':'本页没有指令，请切换事件或分页。'}</p>}{lines.map(({i,c,text})=><button key={i} data-branch={[111,402,403,411].includes(c.code)} style={{marginLeft:Math.min(6,c.indent||0)*22}} onClick={()=>active&&open(map,active.id,page,i)}><small>{i+1}</small> {text}</button>)}</section>:!unit&&(!m.width||!m.height)?<p>工程未提供地图尺寸，请从事件列表选择。</p>:<div className={'journey-map'+(large?' enlarged':'')}><div className="map-controls">{(large||props.canvas)&&<><button onClick={()=>scale(Math.min(4,zoom+.5))}>＋</button><button onClick={()=>scale(Math.max(1,zoom-.5))}>−</button><button onClick={()=>scale(1)}>适应窗口</button></>}<button onClick={()=>{expand(!large);scale(1)}}>{large?'返回':'放大地图'}</button></div>
 <div className="map-area" ref={box}><div className="map-sheet" style={{width:unit*m.width,height:unit*m.height}}><Terrain root={root} m={m}/>{rows.map(e=><button className="place-pin" key={e.id} title={label(e,place)} aria-label={`定位 ${label(e,place)}`} data-lit={hover===e.id} aria-pressed={active?.id===e.id} onClick={()=>point(e)} style={{left:`${100*(e.x+.5)/m.width}%`,top:`${100*(e.y+.5)/m.height}%`}}>{e.id}{props.canvas&&active===e&&<span className="canvas-selected">{label(e,place)} · {e.x}, {e.y}</span>}</button>)}</div></div></div>}
 {(!props.canvas||!m.width||!m.height)&&<section className="journey-events"><header><input placeholder="找事件" value={filter} onChange={e=>search(e.target.value)}/><label><input type="checkbox" checked={hide} onChange={()=>toggle(!hide)}/> 隐藏空事件</label></header><div>{rows.map(list)}{!rows.length&&<p>{filter||hide?'没有匹配的事件。':'地图没有事件。'}</p>}</div></section>}</div></section>
 <article key={`${active?.id}-${page}`}><header>{active&&<EventSprite root={root} event={active}/>}<h2>{active?label(active,place):'此处没有事件'}</h2>{!active&&(filter||hide)&&<button className="clear-filter" onClick={()=>{search('');toggle(false)}}>清除筛选</button>}{active&&<button className="inspect-commands" onClick={()=>open(map,active.id,page,0)}>查看原指令</button>}</header>
 {active&&<>{props.canvas&&<section className="coordinate-info"><small>事件 #{active.id} · {active.pages.length} 个事件页</small><p>地图坐标　({active.x}, {active.y})</p><button onClick={props.layout}>调整个人布局</button></section>}<div className="journey-pages">{active.pages.map((_,i)=><button key={i} aria-pressed={i===page} onClick={()=>visit(map,active.id,i)}>第 {i+1} 页</button>)}</div>
 <p className="journey-note">脚本中的可能结果 · 不代表存档进度</p>
 {lines.map(({c,i,text})=><div className="outcome" key={i} data-code={c.code} style={{marginLeft:Math.min(5,c.indent||0)*14}}>{c.code===101&&<Portrait root={root} name={String(c.parameters[0]||'')} index={Number(c.parameters[1])}/>}<button title="定位原指令" onClick={()=>open(map,active.id,page,i)}>{text}</button>{c.code===201&&c.parameters[0]===0&&maps.some(t=>t.id===c.parameters[1])&&<button className="visit-place" onClick={()=>visit(Number(c.parameters[1]),0,0)}>查看地点 →</button>}{c.code===117&&trace(Number(c.parameters[0]))}</div>)}
 {!lines.length&&<p>没有可直接说明的结果，请查看原指令。</p>}
 {[...needs].map(id=>{const hits=links.filter(l=>l.code===126?l.parameters[0]===id&&l.parameters[1]===0:[302,605].includes(l.code)&&l.parameters[0]===0&&l.parameters[1]===id);return <section className="journey-related" key={id}><h3>{itemName(atlas,id)} · 可能来源</h3>{hits.map((l,i)=>l.Map?<button key={i} onClick={()=>open(l.Map,l.Event,l.Page,l.Line)}>{source(l)} · {describe(l,atlas,place)}</button>:<div key={i}>{source(l)}{trace(l.Event)}</div>)}{!hits.length&&(atlas?'未找到已索引的来源':'尚无来源索引')}</section>})}
 {!!unit&&lines.length<6&&<section className="journey-related"><h3>附近事件</h3>{rows.filter(e=>e!==active).map(e=>({e,d:Math.abs(e.x-active.x)+Math.abs(e.y-active.y)})).sort((a,b)=>a.d-b.d).slice(0,5).map(({e,d})=><button key={e.id} onClick={()=>choose(e.id)}>{label(e,place)}<small>相隔 {d} 格</small></button>)}</section>}</>}
 {props.error&&<p>{props.error} <button onClick={props.retry}>重试</button></p>}{!!atlas?.skipped?.length&&<small title={atlas.skipped.join('、')}>有 {atlas.skipped.length} 个数据文件未能读取，关联可能不全。</small>}</article>
 <dialog ref={picker} className="star-dialog"><header>选择附近事件<button onClick={()=>picker.current?.close()}>关闭</button></header><div className="pin-list">{rows.filter(e=>near.includes(e.id)).map(list)}</div></dialog></main>;
}

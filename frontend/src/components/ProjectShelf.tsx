import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, FolderPlus, X } from "lucide-react";
import { ProjectCover } from '../pages/Dashboard';
import { listDrafts } from './FieldGuide';
import { Events } from '@wailsio/runtime';
import './shelf.css';
import { AppService, EventService } from "../../bindings/rpgScriptTool/internal/service";
import { useToast } from "./ui/Toast";

type Book = { path: string; name: string; pinned?: boolean; removed?: boolean };
const key = "star.projects.v1";
const book = (path: string): Book => ({ path, name: path.split(/[\\/]/).filter(Boolean).pop() || path });
function readBooks(): Book[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(data)
      ? data.filter((b) => typeof b?.path === "string" && typeof b.name === "string")
      : [];
  } catch {
    return [];
  }
}

export type ShelfData = {path:string; maps?:{id:number;name:string}[];system?:{Title1Name:string;Title2Name:string}};
export function ProjectShelf({ path, change, data, drafts }: { path: string; change: (path: string) => void; data?:ShelfData;drafts:()=>void }) {
  const [visible,setVisible]=useState(false);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [history,setHistory]=useState<Record<string,string[]>>({});
  const [status,setStatus]=useState('');
  const [common,setCommon]=useState<{path:string;count:number}>();
  useEffect(()=>{
    if(!visible||!path)return;
    let live=true;
    EventService.ListCommonEvents().then(rows=>{
      if(live&&Array.isArray(rows))setCommon({path,count:rows.length});
    }).catch(()=>{if(live)setCommon(undefined)});
    return()=>{live=false};
  },[path,visible]);
  useEffect(()=>{
    if(!path)return;
    let live=true,sequence=0;
    const refresh=async()=>{
      const id=++sequence;
      try{
        const s=await AppService.GetDashboard();
        if(!live||sequence!==id||s.projectPath!==path)return;
        setStatus(s.scanning?'正在扫描…':'');
        if(s.lastScanAt&&!s.scanning){
          const line=`${s.lastScanAt} · ${s.fileCount} 文件 · ${s.variableCount} 变量 · ${s.callCount} 引用`;
          setHistory(old=>({...old,[path]:[line,...(old[path]||[]).filter(x=>x!==line)].slice(0,4)}));
        }
      }catch{if(live&&sequence===id)setStatus('扫描状态不可用')}
    };
    setStatus('');
    if(visible)void refresh();
    const off=Events.On('scan:done',event=>{
      const err=(event.data as {error?:string})?.error;
      if(err){sequence++;setStatus(`扫描失败：${err}`)}else void refresh();
    });
    return()=>{live=false;off()};
  },[path,visible]);
  // 仅保留本次会话中已打开工程的缩略图，不跨工程读取文件。
  const previews=useRef(new Map<string,string>());
  function rememberCover(){
    const stamp=dialog.current?.querySelector<HTMLElement>('[data-current=true] .project-stamp');
    if(!stamp||!path)return;
    const map=stamp.querySelector<HTMLCanvasElement>('canvas[data-ready=yes]');
    const titles=Array.from(stamp.style.backgroundImage.matchAll(/url\("(data:image\/[^" ]+)"\)/g),m=>m[1]);
    if(!map&&!titles.length)return;
    const cache=previews.current;
    async function render(){
      const thumb=document.createElement('canvas');
      thumb.width=640;thumb.height=248;
      const ctx=thumb.getContext('2d');
      if(!ctx)return;
      const draw=(img:HTMLCanvasElement|HTMLImageElement)=>{
        const ratio=Math.max(thumb.width/img.width,thumb.height/img.height);
        const w=img.width*ratio,h=img.height*ratio;
        ctx.drawImage(img,(thumb.width-w)/2,(thumb.height-h)/2,w,h);
      };
      if(map)draw(map);
      else for(const url of titles.reverse()){
        const img=new Image();img.src=url;await img.decode();draw(img);
      }
      cache.delete(path);
      cache.set(path,thumb.toDataURL('image/webp',.84));
      if(cache.size>16)cache.delete(cache.keys().next().value!);
    }
    void render().catch(()=>cache.delete(path));
  }
  const art=(b:Book)=><span className="shelf-art" aria-hidden="true">{visible&&b.path===path&&data?<ProjectCover guide={{root:path,maps:data.maps||[],atlas:data}} fallback={b.name}/>:previews.current.has(b.path)?<img alt="" src={previews.current.get(b.path)}/>:<strong>{b.removed?'◇':b.name}</strong>}</span>;
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [books, setBooks] = useState(readBooks);
  const [editing, edit] = useState("");
  const [name, rename] = useState("");
  const [removing, remove] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    if (path)
      setBooks((old) =>
        [old.find((b) => b.path === path) || book(path), ...old.filter((b) => b.path !== path)].map(
          (b) => (b.path === path ? { ...b, removed: false } : b),
        ),
      );
  }, [path]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(books));
    } catch {
      toast.push("无法保存工程列表", "err");
    }
  }, [books, toast]);
  const active = books.filter((b) => !b.removed).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const removed = books.filter((b) => b.removed);
  function displayName(b:Book){
    const peers=books.filter(other=>other.name===b.name&&other.path!==b.path);
    if(!peers.length)return b.name;
    const parts=b.path.split(/[\\/]/);
    for(let i=2;i<=parts.length;i++){
      const suffix=parts.slice(-i).join('/');
      if(peers.every(other=>other.path.split(/[\\/]/).slice(-i).join('/')!==suffix)){
        return `${b.name} · ${parts[parts.length-1]===b.name?parts.slice(-i,-1).join('/'):suffix}`;
      }
    }
    return `${b.name} · ${b.path}`;
  }
  function patch(b: Book, fields: Partial<Book>) {
    setBooks((old) => old.map((item) => (item.path === b.path ? { ...item, ...fields } : item)));
    fail("");
    edit("");
    remove("");
  }
  async function open(target?: string, discard?: Book) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      const selected = target || (await AppService.SelectProjectDir());
      if (!selected) return;
      if (selected !== path) {
        rememberCover();
        const next = await AppService.OpenProject(selected);
        if (!next.projectPath) throw Error("工程未打开");
        if (discard) patch(discard, { removed: true });
        change(next.projectPath);
      }
      dialog.current?.close();
    } catch (e) {
      fail(`未能打开工程，请检查目录是否已移动或缺少 data 文件夹。${String(e)}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="book-name"
        title={path}
        onClick={() => {
          edit("");
          remove("");
          fail("");
          const totals:Record<string,number>={};
          for(const b of active){const rows=listDrafts(b.path);if(rows)totals[b.path]=rows.length}
          setCounts(totals);
          setVisible(true);
          dialog.current?.showModal();
        }}
      >
        <b className="companion-logo"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20"><path fill="currentColor" d="M10 0Q11 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0"/></svg>星笺</b>
        <span>{active.find((b) => b.path === path)?.name || "工程库"}</span>
        <ChevronDown size={16} />
      </button>
      <dialog
        ref={dialog}
        className="shelf-drawer"
        aria-label="工程书库"
        onClose={()=>setVisible(false)}
        onClick={e=>{if(!busy&&e.target===e.currentTarget&&e.clientX>=e.currentTarget.getBoundingClientRect().right)e.currentTarget.close()}}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <header>
          <div><h2>工程书库</h2><p>切换工程、查看扫描记录与草稿</p></div>
          <button aria-label="关闭" disabled={busy} onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </header>
        <div className="shelf-open">
          <button className="shelf-primary" disabled={busy} onClick={()=>open()}><FolderPlus size={15}/>打开 MV / MZ 目录</button>
          <p>打开目录不会修改游戏文件。事件编辑需确认保存后才写入工程。</p>
        </div>
        {error && <p role="alert">{error}</p>}
        <fieldset disabled={busy} className="shelf-body">
          <h3>游戏收藏（{active.length}）</h3>
          <div className="shelf-grid">
          {active.map((b) => (
            <div className="shelf-item" data-current={b.path===path} key={b.path}>
              <button className="shelf-cover" aria-label={`打开 ${b.name}`} disabled={b.path===path} onClick={()=>open(b.path)}>{art(b)}</button>
              {editing === b.path ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = name.trim();
                    if (!value || active.some((x) => x.path !== b.path && x.name === value))
                      return fail("请输入非空且不重复的工程名称");
                    patch(b, { name: value });
                  }}
                >
                  <input
                    aria-label="工程名称"
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                    autoFocus
                    onFocus={e=>e.target.select()}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        edit("");
                        fail("");
                      }
                    }}
                  />
                  <button title="确认">
                    <Check size={17} />
                  </button>
                  <button
                    type="button"
                    title="取消"
                    onClick={() => {
                      edit("");
                      fail("");
                    }}
                  >
                    <X size={17} />
                  </button>
                </form>
              ) : (
                <>
                  <div className="shelf-title"><strong>{displayName(b)}</strong>{counts[b.path]>0&&<small>草稿 {counts[b.path]}</small>}</div>
                  <p title={b.path}>{[b.path===path?'当前工程':previews.current.has(b.path)?'最近打开':'本机工程',b.path===path&&data?.maps&&`${data.maps.length} 地图`,b.path===path&&common?.path===path&&`${common.count} 公共事件`,b.pinned&&'置顶'].filter(Boolean).join(' · ')}</p>
                  <details className="shelf-path"><summary>工程目录</summary>{b.path}</details>
                  <div className="shelf-actions">
                  <button disabled={b.path===path} className={b.path===path?'':'shelf-primary'} onClick={()=>open(b.path)}>{b.path===path?'当前工程':'切换'}</button>
                  <button
                    title={b.pinned?'取消置顶':'置顶'}
                    aria-pressed={!!b.pinned}
                    onClick={() => patch(b, { pinned: !b.pinned })}
                  >
                    {b.pinned?'取消置顶':'置顶'}
                  </button>
                  <button
                    title="重命名"
                    onClick={() => {
                      edit(b.path);
                      rename(b.name);
                      remove("");
                      fail("");
                    }}
                  >
                    重命名
                  </button>
                  <button
                    title={active.length === 1 ? "至少保留一个工程" : "移除"}
                    disabled={active.length === 1}
                    onClick={() => {
                      remove(b.path);
                      edit("");
                      fail("");
                    }}
                  >
                    移除
                  </button>
                  </div>
                </>
              )}
              {removing === b.path && (
                <div className="book-remove">
                  仅移出工程库，保留游戏文件。<button onClick={() => remove("")}>取消</button>
                  <button
                    onClick={() =>
                      b.path === path
                        ? open(active.find((x) => x.path !== path)?.path, b)
                        : patch(b, { removed: true })
                    }
                  >
                    确认移除
                  </button>
                </div>
              )}
            </div>
          ))}
          </div>
          {path&&<section className="shelf-scan" data-empty={!status&&!history[path]?.length} aria-label="当前工程扫描记录">
            <div className="shelf-title"><strong>扫描记录</strong><span>{active.filter(b=>b.path===path).map(displayName).join('')}</span></div>
            <button onClick={()=>{dialog.current?.close();drafts()}}>草稿箱 {counts[path]!=null?`(${counts[path]})`:''}</button>
            <div role="status">{status&&<p>{status}</p>}{history[path]?.map(line=><p key={line}>{line}</p>)}{!status&&!history[path]?.length&&'暂无扫描记录'}</div>
          </section>}
          {removed.length>0&&<section className="shelf-removed"><h3>已移除（可恢复）</h3>
            {removed.map(b=><div key={b.path}>{art(b)}<strong title={b.path}>{displayName(b)}</strong><button className="shelf-primary" onClick={()=>patch(b,{removed:false})}>恢复</button></div>)}
          </section>}
        </fieldset>
      </dialog>
    </>
  );
}

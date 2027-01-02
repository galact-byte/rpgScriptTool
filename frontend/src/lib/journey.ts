import { Call } from '@wailsio/runtime';

export interface Command { code:number; indent:number; parameters:unknown[] }
export interface MapEvent { id:number; name:string; x:number; y:number; pages:{image?:{characterName:string;characterIndex:number};conditions?:{itemValid:boolean;itemId:number};list:Command[]}[] }
export interface Scene { width:number; height:number; data:number[]; events:(MapEvent|null)[]; tile:number; sheets:string[]; parallax:string; tables:Record<string,number[][][]> }
export interface Link extends Command { Map:number;Event:number;Page:number;Line:number;Name:string }
export interface Atlas { links:Link[]|null;items:{Name:string;Price:number}[]; skipped?:string[];system:{Title1Name:string;Title2Name:string} }
const request=(method:string,...args:unknown[])=>Call.ByName('rpgScriptTool/internal/service.EventService.Explore'+method,...args);
export const readScene=async(root:string,id:number):Promise<Scene>=>JSON.parse(await request('Map',root,id));
export const readAtlas=async(root:string):Promise<Atlas>=>JSON.parse(await request('Links',root));
export const picture=async(root:string,kind:string,name:string):Promise<string>=>name?request('Image',root,kind,name).catch(()=>''):'';
export function itemName(a:Atlas|undefined,id:unknown){return a?.items?.[Number(id)]?.Name||`物品 #${id}`}
export function describe(c:Command,a:Atlas|undefined,place:(n:number)=>string){
 const p=c.parameters||[],id=Number(p[0]);
 switch(c.code){
 case 101:return String(p[4]||'');
 case 401:case 405:return String(p[0]??'');
 case 402:return `选择 · ${p[1]}`;
 case 403:return '取消选择';
 case 404:return '选择结束';
 case 111:return id===8?`判断是否持有 ${itemName(a,p[1])}`:'条件成立时';
 case 411:return '否则';
 case 412:return '条件结束';
 case 117:return `调用公共事件 #${id}`;
 case 201:return id===0?`前往 ${place(Number(p[1]))}`:'传送目的地由变量决定';
 case 302:case 605:{const price=p[2]===1?p[3]:id===0?a?.items?.[Number(p[1])]?.Price:null;return `出售 ${id===0?itemName(a,p[1]):`${id===1?'武器':'防具'} #${p[1]}`}${price!=null?` · ${price} 金币`:''}`}
 case 125:case 126:{const i=Number(c.code===126);return `${i?itemName(a,id):'金币'} ${p[i]===0?'+':'−'}${p[i+1]===0?'':'变量 #'}${p[i+2]}`}
 case 121:return `开关 #${id}～${p[1]} ${p[2]===0?'开启':'关闭'}`;
 case 122:return `变量 #${id}～${p[1]} ${['设为','增加','减少','乘以','除以','取余'][Number(p[2])]||'变化'} ${p[3]===0?p[4]:'动态值'}`;
 case 355:case 655:case 108:case 408:return /\$hypmod|\\TE\{/i.test(String(p[0]))?String(p[0]):'';
 default:return '';
 }
}
export function label(e:MapEvent,place:(n:number)=>string){
 if(e.name&&!/^EV\d+$/i.test(e.name))return e.name;
 for(const page of e.pages||[]){for(const c of page.list||[]){if(c.code===302)return '商店';if(c.code===201)return describe(c,undefined,place);if(c.code===101&&c.parameters?.[4])return String(c.parameters[4]);if(c.code===126)return '物品变动';if(c.code===401)return String(c.parameters?.[0]||'对话').slice(0,18)}}
 return `${e.pages?.some(p=>p.image?.characterName)?'地点标记':'事件'} (${e.x}, ${e.y})`;
}
export async function renderTerrain(canvas:HTMLCanvasElement,root:string,m:Scene,live:()=>boolean){
 const {width:w,height:h,tile:t,data}=m;
 if(!m.sheets?.length||!data||data.length<4*w*h)return '缺少地图图块，显示坐标示意图';
 const load=async(kind:string,n:string)=>{const url=await picture(root,kind,n);if(!url||!live())return;const img=new Image();img.src=url;try{await img.decode();return img}catch{return}};
 const sheets=await Promise.all(m.sheets.slice(0,9).map(n=>load('tilesets',n)));
 const bg=await load('parallaxes',m.parallax);if(!live())return '';
 const size=Math.min(t,Math.max(2,2*Math.floor(1200/Math.max(w,h))));canvas.width=w*size;canvas.height=h*size;
 const g=canvas.getContext('2d');if(!g)return '无法绘制地图';if(bg)g.drawImage(bg,0,0,canvas.width,canvas.height);
 let missing=false,drawn=false;
 for(let i=0;i<4*w*h;i++){
  const id=data[i];if(id<=0||id>=8192)continue;
  const x=i%w,y=Math.floor(i/w)%h;
  function paint(s:number,u:number,v:number,j?:number){const sheet=sheets[s];if(!sheet||!g){missing=true;return}const f=j==null?1:.5;g.drawImage(sheet,u*t,v*t,t*f,t*f,(x+(j==null?0:j%2/2))*size,(y+(j==null?0:Math.floor(j/2)/2))*size,size*f,size*f);drawn=true}
  if(id<2048){paint(id>=1536?4:5+(id>>8),id%8+8*((id>>7)&1),(id>>3)%16);continue}
  const k=Math.floor((id-2048)/48),row=k>>3,col=k%8;
  let s=0,u=2*col,v=0,kind='FLOOR';
  if(k<16){u=k<4?(k>=2?6:0):8*(col>>2);v=k<4?3*(k%2):row*6+3*((col>>1)%2);if(k>=4&&k%2){u+=6;kind='WATERFALL'}}
  else if(k<48){s=1;v=3*(row-2)}else if(k<80){s=2;v=2*(row-6);kind='WALL'}else{s=3;v=Math.floor((row-10)*2.5+(row%2)*.5);if(row%2)kind='WALL'}
  const parts=m.tables?.[kind]?.[(id-2048)%48];if(parts?.length!==4||parts.some(q=>!Array.isArray(q)||q.length!==2)){missing=true;continue}
  parts.forEach(([a,b],j)=>paint(s,u+a/2,v+b/2,j));
 }
 canvas.dataset.ready=drawn?'yes':'no';return !drawn?'无可绘制图块，显示坐标示意图':missing?'部分地图素材不可用':'';
}

import { Input, Select } from '@/components/ui/Input';

const types = ['物品持有数','武器持有数','防具持有数','角色属性','敌人属性','地图人物','队伍成员的角色编号','其他统计','上次行动（MZ）'];
const stats = ['地图编号','队伍人数','金币','步数','游戏时间（秒）','计时器（秒）','存档次数','战斗次数','胜利次数','逃跑次数'];
const last = ['技能编号','物品编号','行动角色编号','行动敌人序号','目标角色编号','目标敌人序号'];
const attributes = ['生命值','魔法值','最大生命值','最大魔法值','攻击力','防御力','魔法攻击力','魔法防御力','敏捷','幸运'];
const properties: Record<number,string[]> = {
  3: ['等级','经验值',...attributes,'技力（MZ）'],
  4: [...attributes,'技力（MZ）'],
  5: ['地图 X 坐标','地图 Y 坐标','朝向','屏幕 X 坐标','屏幕 Y 坐标'],
};

export function gameDataLabel(values: unknown[]) {
  const [type,id,prop]=values.map(Number);
  if(type===7)return stats[id] ?? `统计项目 #${id}`;
  if(type===8)return `上次行动 · ${last[id] ?? id}`;
  if(!types[type])return `游戏数据 #${type}`;
  const target=type===5 && id<=0 ? (id===-1?'玩家':'当前事件') : `${types[type]} #${type===4||type===6?id+1:id}`;
  return properties[type] ? `${target} · ${properties[type][prop] ?? prop}` : target;
}

export function GameDataFields({ values, change }: { values: unknown[]; change: (tail: number[]) => void }) {
  const [type, id, property] = values.map(Number);
  function options(label:string, list:string[], value:number, update:(n:number)=>void) {
    return <label>{label}<Select aria-label={label} value={value} onChange={e=>update(Number(e.target.value))}>
      {!list[value] && <option value={value}>未识别（{value}）</option>}
      {list.map((name,i)=><option key={i} value={i}>{name}</option>)}
    </Select></label>;
  }
  const setId = (n:number) => change([type,n,property ?? 0]);
  const indexed = type===4 || type===6;
  const label = ['物品编号','武器编号','防具编号','角色编号','敌人位置','事件编号','队伍位置'][type];
  return <>
    {options('数据类型',types,type,n=>change([n,n<4?1:0,0]))}
    {type===7 && options('统计项目',stats,id,setId)}
    {type===8 && options('行动数据',last,id,setId)}
    {type===5 && <label>地图人物<Select value={id>0?1:id} onChange={e=>setId(Number(e.target.value))}>
      <option value={-1}>玩家</option><option value={0}>当前事件</option><option value={1}>指定事件</option>
    </Select></label>}
    {label && (type!==5 || id>0) && <label>{label}<Input type="number" min={1} value={indexed?id+1:id} onChange={e=>setId(Math.max(1,Math.trunc(Number(e.target.value)))-(indexed?1:0))}/></label>}
    {properties[type] && options('读取属性',properties[type],property,n=>change([type,id,n]))}
  </>;
}

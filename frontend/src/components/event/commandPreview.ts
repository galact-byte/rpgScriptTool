import type {
  EventCommandDTO,
  NamedID,
  CommonEventSummary,
  SystemLists,
  ProjectDataLists,
} from "../../../bindings/rpgScriptTool/internal/model/models";
import { gameDataLabel } from './GameDataFields';
import { BALLOON_ICONS, ROUTE_STEP_LABEL } from "./commandCatalog";

export function named(list: NamedID[] | null | undefined, id: number, fallback: string) {
  const hit = (list || []).find((n) => n.id === id);
  // 参考 RM 事件编辑器：优先显示名称文本
  if (hit?.name) return hit.name;
  return hit ? `#${id}` : `${fallback}#${id}`;
}

export function cmdPreview(
  c: EventCommandDTO,
  maps: NamedID[],
  commons: CommonEventSummary[],
  sys: SystemLists | null,
  data: ProjectDataLists | null,
  siblings?: EventCommandDTO[],
  idx?: number
): string {
  const p = c.parameters || [];
  switch (c.code) {
    case 101:
      return [p[4], p[0] && `头像 ${p[0]} #${p[1]}`, ['窗口','暗淡','透明'][Number(p[2])], ['上方','中间','下方'][Number(p[3])]].filter(Boolean).join(' · ');
    case 105:
      return `速度 ${p[0]} · ${p[1]?'禁止快进':'允许快进'}`;
    case 401:
    case 405:
    case 108:
    case 408:
    case 355:
    case 655:
    case 356:
    case 118:
    case 119:
      return String(p[0] ?? "");
    case 102:
      return Array.isArray(p[0]) ? (p[0] as string[]).join(" | ") : "";
    case 111: {
      const t = Number(p[0] ?? 0);
      if (t === 12) return `脚本: ${p[1] ?? ""}`;
      if (t === 0) return `${named(sys?.switches, Number(p[1] ?? 1), "开关")} ${p[2] === 0 ? "开启" : "关闭"}`;
      if (t === 1) return `${named(sys?.variables, Number(p[1] ?? 1), "变量")} ${['＝','≥','≤','＞','＜','≠'][Number(p[4])] ?? '?'} ${p[2]===1?'变量 #':''}${p[3]}`;
      if (t === 2) return `独立开关 ${p[1] ?? "A"} ${p[2]===0?'开启':'关闭'}`;
      return JSON.stringify(p);
    }
    case 117: {
      const id = Number(p[0] ?? 0);
      const ce = commons.find((x) => x.id === id);
      return ce ? `#${id} ${ce.name}` : `公共事件 #${id}`;
    }
    case 121:
      return `开关 ${p[0]===p[1]?p[0]:`${p[0]}–${p[1]}`} ${p[2] === 0 ? "开启" : "关闭"}`;
    case 122: {
      const op=['设为','加上','减去','乘以','除以','取余'][Number(p[2])];
      const value=p[3]===3 ? gameDataLabel(p.slice(4)) : [String(p[4]),`变量 #${p[4]}`,`随机数 ${p[4]}～${p[5]}`,'',`脚本 ${p[4]}`][Number(p[3])];
      return op && value ? `变量 ${p[0]===p[1]?p[0]:`${p[0]}–${p[1]}`} ${op} ${value}` : JSON.stringify(p);
    }
    case 123:
      return `独立开关 ${p[0]} ${p[1] === 0 ? "开启" : "关闭"}`;
    case 125: {
      const sign = Number(p[0]) === 1 ? "-" : "+";
      return `金钱 ${sign}${p[2] ?? 0}`;
    }
    case 126: {
      const sign = Number(p[1]) === 1 ? "-" : "+";
      const id = Number(p[0] ?? 1);
      return `${named(data?.items, id, "物品")} ${sign}${p[3] ?? 1}`;
    }
    case 127: {
      const sign = Number(p[1]) === 1 ? "-" : "+";
      return `${named(data?.weapons, Number(p[0] ?? 1), "武器")} ${sign}${p[3] ?? 1}`;
    }
    case 128: {
      const sign = Number(p[1]) === 1 ? "-" : "+";
      return `${named(data?.armors, Number(p[0] ?? 1), "防具")} ${sign}${p[3] ?? 1}`;
    }
    case 201: {
      if (p[0] === 1) return `地图变量 #${p[1]} · X 变量 #${p[2]} · Y 变量 #${p[3]}`;
      const mapId = Number(p[1] ?? 0);
      const m = maps.find((x) => x.id === mapId);
      return `${m ? m.name : `地图${mapId}`} (${p[2]},${p[3]})`;
    }
    case 205: {
      const char = Number(p[0] ?? -1);
      const route = p[1] as { list?: unknown[]; wait?: boolean; repeat?: boolean; skippable?: boolean } | undefined;
      const n = (route?.list || []).filter((s: any) => s && s.code !== 0).length;
      const who = char === -1 ? "玩家" : char === 0 ? "本事件" : `事件${char}`;
      return `${who} · ${n} 步${route?.wait ? " · 等待" : ""}${route?.repeat ? " · 重复" : ""}${route?.skippable ? " · 无视阻碍" : ""}`;
    }
    case 505: {
      const step = p[0] as { code?: number; parameters?: unknown[] } | undefined;
      const sc = Number(step?.code ?? 0);
      const label = ROUTE_STEP_LABEL[sc] || `步骤${sc}`;
      const sp = step?.parameters || [];
      if (sp.length) {
        // 简要参数：等待帧数 / 开关号 / 脚本等
        if (sc === 15) return `${label} ${sp[0] ?? 0} 帧`;
        if (sc === 27 || sc === 28) return `${label} #${sp[0] ?? 1}`;
        if (sc === 29 || sc === 30) return `${label} ${sp[0] ?? ""}`;
        if (sc === 45) return `${label}: ${String(sp[0] ?? "").slice(0, 40)}`;
        if (sc === 14) return `${label} (${sp[0]},${sp[1]})`;
        if (sc === 41) return `${label} ${sp[0] || "(空)"}`;
        if (sc === 44) {
          const a = sp[0] as { name?: string } | string | undefined;
          const nm = typeof a === "string" ? a : a?.name || "";
          return `${label} ${nm}`;
        }
        return `${label} ${JSON.stringify(sp).slice(0, 36)}`;
      }
      return label;
    }
    case 213: {
      const b = BALLOON_ICONS.find((x) => x.id === Number(p[1]));
      const char = Number(p[0] ?? 0);
      const who = char === -1 ? "玩家" : char === 0 ? "本事件" : `事件${char}`;
      return `${who} · ${b ? b.name : `气球#${p[1]}`}`;
    }
    case 230:
      return `${p[0] ?? 0} 帧`;
    case 241:
    case 245:
    case 249:
    case 250: {
      const a = p[0] as { name?: string } | string | undefined;
      return typeof a === "string" ? a : a?.name || "";
    }
    case 242:
    case 246:
      return `${p[0] ?? 0} 秒`;
    case 402:
      return `选项${p[0]}: ${p[1]}`;
    case 311:
    case 312:
    case 326:
    case 331:
    case 332:
    case 342: {
      // [actorMode, actorId, op, operandType, value, ...]  op 0增1减
      const who =
        Number(p[0]) === 0
          ? Number(p[1]) === 0
            ? "全体"
            : `角色#${p[1]}`
          : `变量#${p[1]}→角色`;
      const sign = Number(p[2]) === 1 ? "-" : "+";
      const val = Number(p[3]) === 1 ? `变量#${p[4]}` : String(p[4] ?? 0);
      return `${who} ${sign}${val}`;
    }
    case 313:
    case 333: {
      const who = Number(p[0]) === 0 ? (Number(p[1]) === 0 ? "全体" : `角色#${p[1]}`) : `变量#${p[1]}`;
      const sign = Number(p[2]) === 0 ? "+" : "-";
      return `${who} 状态#${p[3] ?? 1} ${sign}`;
    }
    case 314:
    case 334:
      return Number(p[0]) === 0
        ? Number(p[1]) === 0
          ? "全体"
          : `角色#${p[1]}`
        : `变量#${p[1]}→角色`;
    case 315: {
      // 增减经验值 [actorMode, actorId, op, operandType, value, showLevelUp]
      const who =
        Number(p[0]) === 0
          ? Number(p[1]) === 0
            ? "全体"
            : `角色#${p[1]}`
          : `变量#${p[1]}→角色`;
      const sign = Number(p[2]) === 1 ? "-" : "+";
      const val = Number(p[3]) === 1 ? `变量#${p[4]}` : String(p[4] ?? 0);
      const lv = p[5] ? " · 显示升级" : "";
      return `${who} EXP ${sign}${val}${lv}`;
    }
    case 316: {
      const who =
        Number(p[0]) === 0
          ? Number(p[1]) === 0
            ? "全体"
            : `角色#${p[1]}`
          : `变量#${p[1]}→角色`;
      const sign = Number(p[2]) === 1 ? "-" : "+";
      const val = Number(p[3]) === 1 ? `变量#${p[4]}` : String(p[4] ?? 0);
      return `${who} Lv ${sign}${val}`;
    }
    case 317: {
      const who =
        Number(p[0]) === 0
          ? Number(p[1]) === 0
            ? "全体"
            : `角色#${p[1]}`
          : `变量#${p[1]}→角色`;
      const params = ["MHP", "MMP", "ATK", "DEF", "MAT", "MDF", "AGI", "LUK"];
      const pi = Number(p[2] ?? 0);
      const sign = Number(p[3]) === 1 ? "-" : "+";
      const val = Number(p[4]) === 1 ? `变量#${p[5]}` : String(p[5] ?? 0);
      return `${who} ${params[pi] || `#${pi}`} ${sign}${val}`;
    }
    case 318: {
      const who =
        Number(p[0]) === 0
          ? Number(p[1]) === 0
            ? "全体"
            : `角色#${p[1]}`
          : `变量#${p[1]}→角色`;
      const learn = Number(p[2]) === 0 ? "学会" : "遗忘";
      return `${who} ${learn} 技能#${p[3] ?? 1}`;
    }
    case 319:
      return `角色#${p[0] ?? 1} 装备 部位${p[1] ?? 0} → 物品#${p[2] ?? 0}`;
    case 320:
      return `角色#${p[0] ?? 1} 名字 → ${p[1] ?? ""}`;
    case 321:
      return `角色#${p[0] ?? 1} 职业 → #${p[1] ?? 1}`;
    case 324:
      return `角色#${p[0] ?? 1} 昵称 → ${p[1] ?? ""}`;
    case 325:
      return `角色#${p[0] ?? 1} 简介`;
    default:
      return p.length ? JSON.stringify(p).slice(0, 72) : "";
  }
}

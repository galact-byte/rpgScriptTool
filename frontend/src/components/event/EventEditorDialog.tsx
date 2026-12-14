import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { EventService } from "../../../bindings/rpgScriptTool/internal/service";
import type {
  EventDetail,
  EventPageDetail,
  EventCommandDTO,
  NamedID,
  CommonEventSummary,
  SystemLists,
  ProjectDataLists,
  AudioFile,
} from "../../../bindings/rpgScriptTool/internal/model/models";
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Save,
  Search,
  Map as MapIcon,
  ListTree,
  Eye,
  EyeOff,
  Pencil,
  Copy,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import {
  CMD_TEMPLATES,
  CMD_GROUPS,
  cmdLabel,
  BALLOON_ICONS,
  ROUTE_STEPS,
  ROUTE_STEP_LABEL,
  expandMoveRoute505,
  type CmdTemplate,
} from "./commandCatalog";
import { MapTilePicker } from "./MapTilePicker";
import { HypQuickInsert } from "./HypQuickInsert";

type Props = {
  detail: EventDetail | null;
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
};

type CtxMenu = { x: number; y: number } | null;

const DEFAULT_PAGE = (): EventPageDetail => ({
  index: 0,
  trigger: 0,
  conditions: {
    switch1Id: 1,
    switch1Valid: false,
    switch2Id: 1,
    switch2Valid: false,
    variableId: 1,
    variableValid: false,
    variableValue: 0,
    selfSwitchCh: "A",
    selfSwitchValid: false,
    actorId: 1,
    actorValid: false,
    itemId: 1,
    itemValid: false,
  },
  list: [{ code: 0, indent: 0, parameters: [] }],
  readable: "",
  readableXml: "",
});

function named(list: NamedID[] | null | undefined, id: number, fallback: string) {
  const hit = (list || []).find((n) => n.id === id);
  // 参考 RM 事件编辑器：优先显示名称文本
  if (hit?.name) return hit.name;
  return hit ? `#${id}` : `${fallback}#${id}`;
}

function cmdPreview(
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
    case 101: {
      // 列表仅显示对话文本（合并后续 401），脸图/说话人只在弹窗编辑时可见
      if (siblings && typeof idx === "number") {
        const lines: string[] = [];
        let i = idx + 1;
        while (i < siblings.length && siblings[i].code === 401) {
          lines.push(String(siblings[i].parameters?.[0] ?? ""));
          i++;
        }
        return lines.filter(Boolean).join(" / ").slice(0, 80);
      }
      return "";
    }
    case 401:
      return ""; // 并入 101 预览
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
      if (t === 0) return `${named(sys?.switches, Number(p[1] ?? 1), "开关")} ${p[2] === 0 ? "ON" : "OFF"}`;
      if (t === 1) return `${named(sys?.variables, Number(p[1] ?? 1), "变量")}`;
      if (t === 2) return `独立开关 ${p[1] ?? "A"}`;
      return JSON.stringify(p);
    }
    case 117: {
      const id = Number(p[0] ?? 0);
      const ce = commons.find((x) => x.id === id);
      return ce ? `#${id} ${ce.name}` : `公共事件 #${id}`;
    }
    case 121:
      return `开关 ${p[0]}..${p[1]} ${p[2] === 0 ? "ON" : "OFF"}`;
    case 122:
      return `变量 ${p[0]}..${p[1]}`;
    case 123:
      return `独立开关 ${p[0]} ${p[1] === 0 ? "ON" : "OFF"}`;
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
      const mapId = Number(p[1] ?? 0);
      const m = maps.find((x) => x.id === mapId);
      return `${m ? m.name : `地图${mapId}`} (${p[2]},${p[3]})`;
    }
    case 205: {
      const char = Number(p[0] ?? -1);
      const route = p[1] as { list?: unknown[]; wait?: boolean; repeat?: boolean } | undefined;
      const n = (route?.list || []).filter((s: any) => s && s.code !== 0).length;
      const who = char === -1 ? "玩家" : char === 0 ? "本事件" : `事件${char}`;
      return `${who} · ${n} 步${route?.wait ? " · 等待" : ""}${route?.repeat ? " · 重复" : ""}`;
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

function triggerLabel(t: number) {
  switch (t) {
    case 0:
      return "行动按钮";
    case 1:
      return "玩家接触";
    case 2:
      return "事件接触";
    case 3:
      return "自动执行";
    case 4:
      return "并行处理";
    default:
      return `未知(${t})`;
  }
}

/** 可搜索的 ID+名称 列表框（参考 RM 开关/变量窗口） */
function IdNameListPicker({
  open,
  onClose,
  title,
  items,
  value,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  items: { id: number; name: string }[];
  value?: number;
  onPick: (id: number) => void;
}) {
  const [q, setQ] = useState("");
  useEffect(() => {
    if (open) setQ("");
  }, [open]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter(
      (it) => String(it.id).includes(s) || (it.name || "").toLowerCase().includes(s)
    );
  }, [items, q]);

  return (
    <Dialog open={open} onClose={onClose} title={title} wide>
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="搜索 ID 或名称…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
        </div>
        <div className="max-h-[55vh] overflow-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="w-20 px-3 py-2 font-medium">ID</th>
                <th className="px-3 py-2 font-medium">名称</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-3 py-8 text-center text-muted-foreground">
                    无匹配项
                  </td>
                </tr>
              ) : (
                filtered.map((it) => (
                  <tr
                    key={it.id}
                    className={cn(
                      "cursor-pointer border-t border-border hover:bg-accent",
                      value === it.id && "bg-accent"
                    )}
                    onClick={() => {
                      onPick(it.id);
                      onClose();
                    }}
                    onDoubleClick={() => {
                      onPick(it.id);
                      onClose();
                    }}
                  >
                    <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{it.id}</td>
                    <td className="px-3 py-1.5 font-medium text-card-foreground">
                      {it.name || "（空）"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            取消
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** RM 风格事件指令选择面板（右键打开） */
function CommandPalette({
  open,
  onClose,
  onPick,
  onPickHyp,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (t: CmdTemplate) => void;
  onPickHyp: (mode: "script" | "te") => void;
}) {
  const [group, setGroup] = useState(CMD_GROUPS[0] || "消息");
  const [q, setQ] = useState("");
  useEffect(() => {
    if (open) {
      setQ("");
      setGroup(CMD_GROUPS[0] || "消息");
    }
  }, [open]);
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return CMD_TEMPLATES.filter((t) => {
      if (s) {
        return (
          t.label.toLowerCase().includes(s) ||
          String(t.code).includes(s) ||
          t.group.includes(s)
        );
      }
      return t.group === group;
    });
  }, [group, q]);

  return (
    <Dialog open={open} onClose={onClose} title="事件指令" wide>
      <div className="flex h-[min(70vh,560px)] gap-3">
        <aside className="w-36 shrink-0 space-y-0.5 overflow-auto rounded-lg border border-border bg-muted p-1">
          {CMD_GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGroup(g);
                setQ("");
              }}
              className={cn(
                "block w-full rounded-md px-2 py-1.5 text-left text-xs font-medium transition",
                !q && group === g
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-card"
              )}
            >
              {g}
            </button>
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="搜索指令名 / code…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
            />
          </div>
          <ul className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
            {items.map((t, i) => (
              <li key={`${t.code}-${t.label}-${i}`}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left text-sm hover:bg-accent"
                  onClick={() => {
                    if (t.group === "自定义") {
                      onPickHyp(t.code === 108 ? "te" : "script");
                      onClose();
                      return;
                    }
                    onPick(t);
                    onClose();
                  }}
                >
                  <span className="w-10 shrink-0 tabular-nums text-xs text-muted-foreground">
                    {t.code}
                  </span>
                  <span className="font-medium text-card-foreground">{t.label}</span>
                  <span className="ml-auto text-[10px] text-muted-foreground">{t.group}</span>
                </button>
              </li>
            ))}
            {!items.length && (
              <li className="p-6 text-center text-sm text-muted-foreground">无匹配指令</li>
            )}
          </ul>
        </div>
      </div>
    </Dialog>
  );
}

export function EventEditorDialog({ detail, open, onClose, onSaved }: Props) {
  const toast = useToast();
  const [mode, setMode] = useState<"view" | "edit">("edit");
  const [draft, setDraft] = useState<EventDetail | null>(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [cmdIdx, setCmdIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [snapshot, setSnapshot] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [sys, setSys] = useState<SystemLists | null>(null);
  const [commons, setCommons] = useState<CommonEventSummary[]>([]);
  const [maps, setMaps] = useState<NamedID[]>([]);
  const [dataLists, setDataLists] = useState<ProjectDataLists | null>(null);
  const [bgmList, setBgmList] = useState<AudioFile[]>([]);
  const [seList, setSeList] = useState<AudioFile[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [hypOpen, setHypOpen] = useState<"script" | "te" | null>(null);
  const [cmdDialog, setCmdDialog] = useState(false);
  const [tileOpen, setTileOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<CtxMenu>(null);
  const [picker, setPicker] = useState<null | {
    type: "switch" | "variable" | "item" | "map" | "common" | "weapon" | "armor" | "audio-bgm" | "audio-se";
    field?: string;
  }>(null);
  const [livePreview, setLivePreview] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open || !detail) return;
    setDraft(JSON.parse(JSON.stringify(detail)));
    setPageIdx(0);
    setCmdIdx(0);
    setMode("edit");
    setLivePreview(detail.pages?.[0]?.readableXml || detail.pages?.[0]?.readable || "");
    EventService.GetSystemLists()
      .then((s) => setSys(s as SystemLists))
      .catch(() => {});
    EventService.ListCommonEvents()
      .then((c) => setCommons((c as CommonEventSummary[]) || []))
      .catch(() => {});
    EventService.ListAllMaps()
      .then((m) => setMaps((m as NamedID[]) || []))
      .catch(() => {});
    EventService.GetProjectDataLists()
      .then((d) => setDataLists(d as ProjectDataLists))
      .catch(() => {});
    EventService.ListAudioBGM()
      .then((a) => setBgmList((a as AudioFile[]) || []))
      .catch(() => {});
    EventService.ListAudioSE()
      .then((a) => setSeList((a as AudioFile[]) || []))
      .catch(() => {});
  }, [open, detail?.eventId, detail?.mapId]);

  const page: EventPageDetail | undefined = draft?.pages?.[pageIdx];
  const list = page?.list || [];
  const cur = list[cmdIdx];

  const schedulePreview = useCallback((cmds: EventCommandDTO[]) => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const xml = await EventService.RenderCommandsPreview(cmds);
        setLivePreview(String(xml || ""));
      } catch {
        /* ignore */
      } finally {
        setPreviewLoading(false);
      }
    }, 280);
  }, []);

  useEffect(() => {
    if (!open || !page?.list) return;
    if (mode === "view") {
      setLivePreview(page.readableXml || page.readable || "");
      return;
    }
    if (previewOpen) schedulePreview(page.list);
    return () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    };
  }, [open, mode, pageIdx, page?.list, schedulePreview, previewOpen]);

  const updatePage = (patch: Partial<EventPageDetail>) => {
    if (!draft) return;
    const pages = [...(draft.pages || [])];
    pages[pageIdx] = { ...pages[pageIdx], ...patch };
    setDraft({ ...draft, pages });
  };

  const updateList = (next: EventCommandDTO[]) => {
    let body = next.map((c) => ({
      ...c,
      parameters: c.parameters ? JSON.parse(JSON.stringify(c.parameters)) : [],
    }));
    while (body.length && body[body.length - 1].code === 0) body.pop();
    body.push({ code: 0, indent: 0, parameters: [] });
    updatePage({ list: body });
  };

  const setCmd = (idx: number, cmd: EventCommandDTO) => {
    const next = [...list];
    // 205 改动时同步 505
    if (cmd.code === 205) {
      // 删掉紧随其后的旧 505
      let end = idx + 1;
      while (end < next.length && next[end].code === 505) end++;
      const conts = expandMoveRoute505(cmd);
      next.splice(idx, end - idx, cmd, ...conts);
      updateList(next);
      return;
    }
    next[idx] = cmd;
    updateList(next);
  };

  const insertCmds = (cmds: EventCommandDTO[]) => {
    const baseIndent = cur?.indent ?? 0;
    const prepared = cmds.map((c) => ({
      ...c,
      indent: (c.indent || 0) + baseIndent,
      parameters: c.parameters ? JSON.parse(JSON.stringify(c.parameters)) : [],
    }));
    const next = [...list];
    const at = Math.min(cmdIdx, Math.max(0, next.length - 1));
    next.splice(at, 0, ...prepared);
    updateList(next);
    setCmdIdx(at);
    setPaletteOpen(false);
    setCtxMenu(null);
  };

  const removeCmd = () => {
    if (!cur || cur.code === 0) return;
    // 删除 205 时连带 505
    if (cur.code === 205) {
      let end = cmdIdx + 1;
      while (end < list.length && list[end].code === 505) end++;
      const next = [...list.slice(0, cmdIdx), ...list.slice(end)];
      updateList(next);
      setCmdIdx(Math.max(0, cmdIdx - 1));
      return;
    }
    if (cur.code === 505) return; // 505 随 205 管理
    const next = list.filter((_, i) => i !== cmdIdx);
    updateList(next);
    setCmdIdx(Math.max(0, cmdIdx - 1));
  };

  const moveCmd = (dir: -1 | 1) => {
    const j = cmdIdx + dir;
    if (j < 0 || j >= list.length) return;
    if (list[cmdIdx]?.code === 0 || list[j]?.code === 0) return;
    if (list[cmdIdx]?.code === 505 || list[j]?.code === 505) return;
    if (list[cmdIdx]?.code === 205 || list[j]?.code === 205) {
      toast.push("移动路线请整体编辑，暂不支持与其他指令对调位置", "info");
      return;
    }
    const next = [...list];
    [next[cmdIdx], next[j]] = [next[j], next[cmdIdx]];
    updateList(next);
    setCmdIdx(j);
  };

  const addPage = () => {
    if (!draft) return;
    const pages = [...(draft.pages || [])];
    const p = DEFAULT_PAGE();
    p.index = pages.length;
    pages.push(p);
    setDraft({ ...draft, pages });
    setPageIdx(pages.length - 1);
    setCmdIdx(0);
  };

  const removePage = () => {
    if (!draft || (draft.pages || []).length <= 1) {
      toast.push("至少保留一页", "err");
      return;
    }
    const pages = (draft.pages || []).filter((_, i) => i !== pageIdx);
    pages.forEach((p, i) => (p.index = i));
    setDraft({ ...draft, pages });
    setPageIdx(Math.max(0, pageIdx - 1));
    setCmdIdx(0);
  };

  const copyPage = () => {
    if (!draft || !page) return;
    const pages = [...(draft.pages || [])];
    const clone = JSON.parse(JSON.stringify(page)) as EventPageDetail;
    clone.index = pages.length;
    pages.push(clone);
    setDraft({ ...draft, pages });
    setPageIdx(pages.length - 1);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const snapId = await EventService.UpdateMapEvent({
        mapId: draft.mapId,
        eventId: draft.eventId,
        name: draft.name,
        note: draft.note,
        x: draft.x,
        y: draft.y,
        pages: (draft.pages || []).map((p) => ({
          ...p,
          list: p.list || [],
        })),
        snapshot,
      });
      toast.push(`已保存事件 #${draft.eventId}${snapId ? ` · 快照#${snapId}` : ""}`);
      onSaved?.();
      const d = (await EventService.GetEventDetail(draft.mapId, draft.eventId)) as EventDetail;
      setDraft(JSON.parse(JSON.stringify(d)));
      setMode("view");
    } catch (e) {
      toast.push(String(e), "err");
    } finally {
      setSaving(false);
    }
  };

  if (!draft) return null;

  const switchName = (id: number) => named(sys?.switches, id, "开关");
  const varName = (id: number) => named(sys?.variables, id, "变量");

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={`${draft.mapName} · #${draft.eventId} ${draft.name || "未命名"}`}
        full
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-lg bg-muted p-0.5">
              <Button size="sm" variant={mode === "view" ? "default" : "ghost"} onClick={() => setMode("view")}>
                <Eye className="h-3.5 w-3.5" /> 预览
              </Button>
              <Button size="sm" variant={mode === "edit" ? "default" : "ghost"} onClick={() => setMode("edit")}>
                <Pencil className="h-3.5 w-3.5" /> 编辑
              </Button>
            </div>
            {(draft.variables || []).slice(0, 8).map((v) => (
              <Badge key={v} className="border-violet-200 bg-violet-100 text-violet-700 dark:border-violet-800 dark:bg-violet-950/70 dark:text-violet-300">
                {v}
              </Badge>
            ))}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPreviewOpen((v) => !v)}
              title={previewOpen ? "隐藏可读预览" : "显示可读预览"}
            >
              {previewOpen ? (
                <>
                  <PanelRightClose className="h-3.5 w-3.5" /> 隐藏预览
                </>
              ) : (
                <>
                  <PanelRightOpen className="h-3.5 w-3.5" /> 显示预览
                </>
              )}
            </Button>
            <div className="ml-auto flex items-center gap-2">
              {mode === "edit" && (
                <>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="checkbox" checked={snapshot} onChange={(e) => setSnapshot(e.target.checked)} />
                    保存前快照
                  </label>
                  <Button size="sm" onClick={save} disabled={saving}>
                    <Save className="h-3.5 w-3.5" /> {saving ? "保存中…" : "保存到工程"}
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" onClick={onClose}>
                关闭
              </Button>
            </div>
          </div>
        }
      >
        <div className="flex h-full min-h-0 flex-col" onClick={() => setCtxMenu(null)}>
          {/* 顶栏：事件名 + 页签 */}
          <div className="shrink-0 space-y-2 border-b border-border bg-muted/80 px-4 py-3">
            {mode === "edit" && (
              <div className="grid gap-2 sm:grid-cols-4">
                <label className="text-xs text-muted-foreground sm:col-span-2">
                  事件名
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </label>
                <label className="text-xs text-muted-foreground sm:col-span-2">
                  备注
                  <Input
                    value={draft.note || ""}
                    placeholder="事件备注（可选）"
                    onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                  />
                </label>
                <div className="text-xs text-muted-foreground sm:col-span-2">
                  地图坐标
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded-lg border border-border bg-card px-3 py-1.5 tabular-nums">
                      ({draft.x}, {draft.y})
                    </span>
                    <Button size="sm" variant="secondary" type="button" onClick={() => setTileOpen(true)}>
                      <MapIcon className="h-3.5 w-3.5" /> 格子画布选点
                    </Button>
                  </div>
                </div>
              </div>
            )}
            <div className="flex items-center gap-1 overflow-auto">
              {(draft.pages || []).map((p, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setPageIdx(i);
                    setCmdIdx(0);
                  }}
                  className={cn(
                    "shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition",
                    pageIdx === i
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-card text-muted-foreground ring-1 ring-border hover:bg-muted"
                  )}
                >
                  页 {i + 1}
                  <span className={cn("ml-1.5 opacity-70", pageIdx === i ? "text-primary-foreground/80" : "text-muted-foreground")}>
                    {triggerLabel(p.trigger).slice(0, 2)}
                  </span>
                </button>
              ))}
              {mode === "edit" && (
                <div className="ml-1 flex shrink-0 gap-1">
                  <Button size="sm" variant="secondary" className="h-7 px-2" onClick={addPage} title="添加页">
                    <Plus className="h-3.5 w-3.5" /> 页
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 px-2" onClick={copyPage} title="复制当前页">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="danger" className="h-7 px-2" onClick={removePage} title="删除当前页">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </div>

          {page && (
            <div
              className={cn(
                "grid min-h-0 flex-1 grid-cols-1",
                previewOpen ? "lg:grid-cols-[240px_1fr_320px]" : "lg:grid-cols-[240px_1fr]"
              )}
            >
              {/* 左：出现条件 */}
              <aside className="min-h-0 overflow-auto border-b border-border bg-muted p-3 lg:border-b-0 lg:border-r">
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  出现条件 / 触发
                </h4>
                {mode === "view" ? (
                  <ConditionsView page={page} switchName={switchName} varName={varName} />
                ) : (
                  <div className="space-y-2.5 text-xs">
                    <CondSwitchRow
                      label="开关1"
                      checked={!!page.conditions?.switch1Valid}
                      id={page.conditions?.switch1Id ?? 1}
                      nameHint={switchName(page.conditions?.switch1Id ?? 1)}
                      onCheck={(v) => updatePage({ conditions: { ...page.conditions, switch1Valid: v } })}
                      onId={(id) => updatePage({ conditions: { ...page.conditions, switch1Id: id } })}
                      onPick={() => setPicker({ type: "switch", field: "switch1Id" })}
                    />
                    <CondSwitchRow
                      label="开关2"
                      checked={!!page.conditions?.switch2Valid}
                      id={page.conditions?.switch2Id ?? 1}
                      nameHint={switchName(page.conditions?.switch2Id ?? 1)}
                      onCheck={(v) => updatePage({ conditions: { ...page.conditions, switch2Valid: v } })}
                      onId={(id) => updatePage({ conditions: { ...page.conditions, switch2Id: id } })}
                      onPick={() => setPicker({ type: "switch", field: "switch2Id" })}
                    />
                    <label className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={!!page.conditions?.variableValid}
                        onChange={(e) =>
                          updatePage({ conditions: { ...page.conditions, variableValid: e.target.checked } })
                        }
                      />
                      <span className="w-10">变量≥</span>
                      <button
                        type="button"
                        className="min-w-0 flex-1 truncate rounded-md border border-border bg-card px-2 py-1 text-left text-xs font-medium text-card-foreground hover:border-primary/40"
                        onClick={() => setPicker({ type: "variable", field: "variableId" })}
                        title={varName(page.conditions?.variableId ?? 1)}
                      >
                        {varName(page.conditions?.variableId ?? 1)}
                      </button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        onClick={() => setPicker({ type: "variable", field: "variableId" })}
                      >
                        选
                      </Button>
                      <span className="text-muted-foreground">≥</span>
                      <Input
                        className="h-7 w-14"
                        type="number"
                        value={page.conditions?.variableValue ?? 0}
                        onChange={(e) =>
                          updatePage({
                            conditions: { ...page.conditions, variableValue: Number(e.target.value) || 0 },
                          })
                        }
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={!!page.conditions?.selfSwitchValid}
                        onChange={(e) =>
                          updatePage({
                            conditions: { ...page.conditions, selfSwitchValid: e.target.checked },
                          })
                        }
                      />
                      独立开关
                      <Select
                        className="h-7 w-14"
                        value={page.conditions?.selfSwitchCh || "A"}
                        onChange={(e) =>
                          updatePage({ conditions: { ...page.conditions, selfSwitchCh: e.target.value } })
                        }
                      >
                        {["A", "B", "C", "D"].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="block pt-1">
                      <span className="text-muted-foreground">触发条件</span>
                      <Select
                        className="mt-0.5"
                        value={String(page.trigger ?? 0)}
                        onChange={(e) => updatePage({ trigger: Number(e.target.value) })}
                      >
                        <option value="0">行动按钮</option>
                        <option value="1">玩家接触</option>
                        <option value="2">事件接触</option>
                        <option value="3">自动执行</option>
                        <option value="4">并行处理</option>
                      </Select>
                    </label>
                  </div>
                )}
              </aside>

              {/* 中：指令列表 + 参数 */}
              <section className="relative flex min-h-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
                {mode === "edit" && (
                  <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-card px-2 py-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setPaletteOpen(true)}>
                      <Plus className="h-3.5 w-3.5" /> 插入指令
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => moveCmd(-1)} title="上移">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => moveCmd(1)} title="下移">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="danger" onClick={removeCmd} title="删除">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      右键列表插入 · {list.length} 条 · #{cmdIdx + 1}
                    </span>
                  </div>
                )}

                <ul
                  className="min-h-0 flex-1 overflow-auto bg-[#1e2433] font-mono text-[12px] leading-snug text-[#c8d0e0]"
                  onContextMenu={(e) => {
                    if (mode !== "edit") return;
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY });
                  }}
                >
                  {list.map((c, i) => {
                    const preview = cmdPreview(c, maps, commons, sys, dataLists, list, i);
                    const isEnd = c.code === 0;
                    const isRouteStep = c.code === 505;
                    const title = isEnd
                      ? ""
                      : isRouteStep
                        ? preview || "路线步骤"
                        : cmdLabel(c.code);
                    const sub = isRouteStep ? "" : preview;
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => {
                            setCmdIdx(i);
                            if (mode === "edit" && c.code !== 0 && c.code !== 505) setCmdDialog(true);
                          }}
                          onDoubleClick={() => {
                            setCmdIdx(i);
                            if (mode === "edit" && c.code !== 0 && c.code !== 505) setCmdDialog(true);
                          }}
                          className={cn(
                            "flex w-full items-start gap-1.5 border-l-2 px-2 py-0.5 text-left transition",
                            i === cmdIdx
                              ? "border-amber-400 bg-muted text-foreground"
                              : "border-transparent hover:bg-[#252c3d]",
                            isEnd && "text-muted-foreground"
                          )}
                          style={{ paddingLeft: 8 + (c.indent || 0) * 14 }}
                        >
                          <span
                            className={cn(
                              "shrink-0",
                              c.code === 108 || c.code === 408
                                ? "text-emerald-400"
                                : c.code === 111 || c.code === 411 || c.code === 412
                                  ? "text-sky-400"
                                  : c.code === 101 || c.code === 401
                                    ? "text-amber-300"
                                    : c.code === 205 || c.code === 505
                                      ? "text-fuchsia-300"
                                      : "text-muted-foreground"
                            )}
                          >
                            ◆
                          </span>
                          <span className="w-8 shrink-0 font-sans text-[11px] text-muted-foreground">
                            {c.code !== 0 && !isRouteStep ? c.code : isRouteStep ? "·" : ""}
                          </span>
                          <span className="shrink-0 font-sans font-medium text-[#e8ecf4]">
                            {title}
                          </span>
                          {sub && (
                            <span className="min-w-0 truncate font-sans text-[#9aa8c0]">{sub}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {/* 右键菜单 */}
                {ctxMenu && mode === "edit" && (
                  <div
                    className="fixed z-[80] min-w-[160px] rounded-lg border border-border bg-card py-1 text-sm shadow-xl"
                    style={{ left: ctxMenu.x, top: ctxMenu.y }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      className="block w-full px-3 py-1.5 text-left hover:bg-accent"
                      onClick={() => {
                        setCtxMenu(null);
                        setPaletteOpen(true);
                      }}
                    >
                      插入事件指令…
                    </button>
                    <button
                      className="block w-full px-3 py-1.5 text-left hover:bg-accent"
                      onClick={() => {
                        setCtxMenu(null);
                        removeCmd();
                      }}
                    >
                      删除指令
                    </button>
                    <button
                      className="block w-full px-3 py-1.5 text-left text-muted-foreground hover:bg-muted"
                      onClick={() => setCtxMenu(null)}
                    >
                      取消
                    </button>
                  </div>
                )}

                {mode === "edit" && (
                  <div className="shrink-0 border-t border-border bg-muted px-3 py-2 text-[11px] text-muted-foreground">
                    单击指令打开编辑弹窗 · 右键插入新指令 · 坐标请用「格子画布」
                  </div>
                )}
              </section>

              {/* 右：可读预览（可隐藏） */}
              {previewOpen && (
                <aside className="flex min-h-0 flex-col bg-[#0f1419]">
                  <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
                    <ListTree className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      可读预览
                    </span>
                    {previewLoading && <span className="text-[10px] text-muted-foreground">刷新中…</span>}
                    <button
                      type="button"
                      className="ml-auto text-[10px] text-muted-foreground hover:text-muted-foreground"
                      onClick={() => setPreviewOpen(false)}
                    >
                      <EyeOff className="inline h-3.5 w-3.5" /> 隐藏
                    </button>
                  </div>
                  <pre className="min-h-0 flex-1 overflow-auto p-3 text-[11px] leading-relaxed text-emerald-300/90">
                    {livePreview || "（空）"}
                  </pre>
                </aside>
              )}
            </div>
          )}
        </div>
      </Dialog>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onPick={(t) => insertCmds(t.build())}
        onPickHyp={(m) => setHypOpen(m)}
      />

      <HypQuickInsert
        open={!!hypOpen}
        mode={hypOpen || "script"}
        onClose={() => setHypOpen(null)}
        onInsert={(cmds) => insertCmds(cmds)}
      />

      <CommandEditorDialog
        open={cmdDialog && mode === "edit" && !!cur && cur.code !== 0}
        cmd={cur}
        cmdIdx={cmdIdx}
        list={list}
        commons={commons}
        maps={maps}
        sys={sys}
        dataLists={dataLists}
        bgmList={bgmList}
        seList={seList}
        onClose={() => setCmdDialog(false)}
        onChangeList={(next, keepIdx) => {
          updateList(next);
          if (typeof keepIdx === "number") setCmdIdx(keepIdx);
        }}
        onOpenPicker={(type) => setPicker({ type })}
      />

      <MapTilePicker
        open={tileOpen}
        mapId={draft?.mapId ?? null}
        value={draft ? { x: draft.x, y: draft.y } : null}
        allowEventId={draft?.eventId}
        title="选择事件坐标（格子画布）"
        onClose={() => setTileOpen(false)}
        onPick={(pos) => {
          if (!draft) return;
          setDraft({ ...draft, x: pos.x, y: pos.y });
        }}
      />

      {/* 各类列表选择器 */}
      <IdNameListPicker
        open={picker?.type === "switch"}
        onClose={() => setPicker(null)}
        title="选择开关"
        items={(sys?.switches || []).map((s) => ({ id: s.id, name: s.name }))}
        onPick={(id) => {
          if (!page || !picker?.field) return;
          if (picker.field === "switch1Id" || picker.field === "switch2Id") {
            updatePage({ conditions: { ...page.conditions, [picker.field]: id } as any });
          }
        }}
      />
      <IdNameListPicker
        open={picker?.type === "variable"}
        onClose={() => setPicker(null)}
        title="选择变量"
        items={(sys?.variables || []).map((s) => ({ id: s.id, name: s.name }))}
        onPick={(id) => {
          if (!page) return;
          if (picker?.field === "variableId") {
            updatePage({ conditions: { ...page.conditions, variableId: id } });
          } else if (cur) {
            // 指令内变量（122 / 111）
            applyPickerToCmd(cur, "variable", id, (c) => setCmd(cmdIdx, c));
          }
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "item"}
        onClose={() => setPicker(null)}
        title="选择物品"
        items={(dataLists?.items || []).map((s) => ({ id: s.id, name: s.name }))}
        value={cur?.code === 126 ? Number(cur.parameters?.[0] ?? 0) : undefined}
        onPick={(id) => {
          if (cur && (cur.code === 126 || cur.code === 104)) {
            applyPickerToCmd(cur, "item", id, (c) => setCmd(cmdIdx, c));
          }
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "weapon"}
        onClose={() => setPicker(null)}
        title="选择武器"
        items={(dataLists?.weapons || []).map((s) => ({ id: s.id, name: s.name }))}
        onPick={(id) => {
          if (cur?.code === 127) applyPickerToCmd(cur, "weapon", id, (c) => setCmd(cmdIdx, c));
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "armor"}
        onClose={() => setPicker(null)}
        title="选择防具"
        items={(dataLists?.armors || []).map((s) => ({ id: s.id, name: s.name }))}
        onPick={(id) => {
          if (cur?.code === 128) applyPickerToCmd(cur, "armor", id, (c) => setCmd(cmdIdx, c));
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "map"}
        onClose={() => setPicker(null)}
        title="选择地图"
        items={maps.map((m) => ({ id: m.id, name: m.name }))}
        value={cur?.code === 201 ? Number(cur.parameters?.[1] ?? 0) : undefined}
        onPick={(id) => {
          if (cur?.code === 201) {
            const p = [...(cur.parameters || [])];
            while (p.length < 6) p.push(0);
            p[0] = 0;
            p[1] = id;
            setCmd(cmdIdx, { ...cur, parameters: p });
          }
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "common"}
        onClose={() => setPicker(null)}
        title="选择公共事件"
        items={commons.map((c) => ({ id: c.id, name: c.name }))}
        value={cur?.code === 117 ? Number(cur.parameters?.[0] ?? 0) : undefined}
        onPick={(id) => {
          if (cur?.code === 117) setCmd(cmdIdx, { ...cur, parameters: [id] });
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "audio-bgm"}
        onClose={() => setPicker(null)}
        title="选择 BGM"
        items={bgmList.map((a, i) => ({ id: i + 1, name: a.name }))}
        onPick={(id) => {
          const a = bgmList[id - 1];
          if (a && cur && (cur.code === 241 || cur.code === 245 || cur.code === 249)) {
            const prev = (cur.parameters?.[0] as any) || {};
            setCmd(cmdIdx, {
              ...cur,
              parameters: [{ name: a.name, volume: prev.volume ?? 90, pitch: prev.pitch ?? 100, pan: prev.pan ?? 0 }],
            });
          }
          setPicker(null);
        }}
      />
      <IdNameListPicker
        open={picker?.type === "audio-se"}
        onClose={() => setPicker(null)}
        title="选择 SE"
        items={seList.map((a, i) => ({ id: i + 1, name: a.name }))}
        onPick={(id) => {
          const a = seList[id - 1];
          if (a && cur && cur.code === 250) {
            const prev = (cur.parameters?.[0] as any) || {};
            setCmd(cmdIdx, {
              ...cur,
              parameters: [{ name: a.name, volume: prev.volume ?? 90, pitch: prev.pitch ?? 100, pan: prev.pan ?? 0 }],
            });
          }
          setPicker(null);
        }}
      />
    </>
  );
}

function applyPickerToCmd(
  cmd: EventCommandDTO,
  kind: string,
  id: number,
  onChange: (c: EventCommandDTO) => void
) {
  const p = [...(cmd.parameters || [])];
  if (kind === "item" && cmd.code === 126) {
    p[0] = id;
  } else if (kind === "item" && cmd.code === 104) {
    p[0] = id;
  } else if (kind === "weapon" && cmd.code === 127) {
    p[0] = id;
  } else if (kind === "armor" && cmd.code === 128) {
    p[0] = id;
  } else if (kind === "variable" && cmd.code === 122) {
    p[0] = id;
    p[1] = id;
  } else if (kind === "variable" && cmd.code === 111) {
    p[1] = id;
  } else if (kind === "switch" && cmd.code === 121) {
    p[0] = id;
    p[1] = id;
  } else if (kind === "switch" && cmd.code === 111) {
    p[1] = id;
  }
  onChange({ ...cmd, parameters: p });
}

function CondSwitchRow({
  label,
  checked,
  id,
  nameHint,
  onCheck,
  onId,
  onPick,
}: {
  label: string;
  checked: boolean;
  id: number;
  nameHint?: string;
  onCheck: (v: boolean) => void;
  onId: (id: number) => void;
  onPick: () => void;
}) {
  return (
    <div className="space-y-0.5">
      <label className="flex flex-wrap items-center gap-1.5">
        <input type="checkbox" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
        <span className="w-10 shrink-0">{label}</span>
        <button
          type="button"
          onClick={onPick}
          className="min-w-0 flex-1 truncate rounded-md border border-border bg-card px-2 py-1 text-left text-xs font-medium text-card-foreground hover:border-primary/40"
          title={nameHint || `#${id}`}
        >
          {nameHint || `#${id}`}
        </button>
        <Button size="sm" variant="outline" className="h-7 px-2" onClick={onPick}>
          选
        </Button>
      </label>
    </div>
  );
}

function ConditionsView({
  page,
  switchName,
  varName,
}: {
  page: EventPageDetail;
  switchName: (id: number) => string;
  varName: (id: number) => string;
}) {
  return (
    <div className="space-y-3 text-xs text-muted-foreground">
      <div>
        <div className="font-semibold text-muted-foreground">出现条件</div>
        <ul className="mt-1 space-y-1.5">
          {page.conditions?.switch1Valid && (
            <li>
              <span className="text-muted-foreground">开关 </span>
              <span className="font-medium text-card-foreground">{switchName(page.conditions.switch1Id)}</span>
            </li>
          )}
          {page.conditions?.switch2Valid && (
            <li>
              <span className="text-muted-foreground">开关 </span>
              <span className="font-medium text-card-foreground">{switchName(page.conditions.switch2Id)}</span>
            </li>
          )}
          {page.conditions?.variableValid && (
            <li>
              <span className="font-medium text-card-foreground">{varName(page.conditions.variableId)}</span>
              <span className="text-muted-foreground"> ≥ {page.conditions.variableValue}</span>
            </li>
          )}
          {page.conditions?.selfSwitchValid && (
            <li>
              独立开关 <span className="font-medium">{page.conditions.selfSwitchCh}</span>
            </li>
          )}
          {!page.conditions?.switch1Valid &&
            !page.conditions?.switch2Valid &&
            !page.conditions?.variableValid &&
            !page.conditions?.selfSwitchValid && <li className="text-muted-foreground">无（始终可出现）</li>}
        </ul>
      </div>
      <div>
        <div className="font-semibold text-muted-foreground">触发条件</div>
        <p className="mt-1 font-medium text-card-foreground">{triggerLabel(page.trigger)}</p>
      </div>
    </div>
  );
}

function CommandFields({
  cmd,
  commons,
  maps,
  sys,
  dataLists,
  bgmList,
  seList,
  onChange,
  onOpenPicker,
}: {
  cmd: EventCommandDTO;
  commons: CommonEventSummary[];
  maps: NamedID[];
  sys: SystemLists | null;
  dataLists: ProjectDataLists | null;
  bgmList: AudioFile[];
  seList: AudioFile[];
  onChange: (c: EventCommandDTO) => void;
  onOpenPicker: (
    type:
      | "switch"
      | "variable"
      | "item"
      | "map"
      | "common"
      | "weapon"
      | "armor"
      | "audio-bgm"
      | "audio-se"
  ) => void;
}) {
  const p = [...(cmd.parameters || [])];
  const setP = (i: number, v: unknown) => {
    const next = [...p];
    while (next.length <= i) next.push(null);
    next[i] = v;
    onChange({ ...cmd, parameters: next });
  };

  const textArea = (idx: number, label = "内容") => (
    <label className="block text-xs text-muted-foreground">
      {label}
      <textarea
        className="mt-1 min-h-[72px] w-full rounded-lg border border-border p-2 font-mono text-xs focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
        value={String(p[idx] ?? "")}
        onChange={(e) => setP(idx, e.target.value)}
      />
    </label>
  );

  if ([401, 108, 408, 355, 655, 356, 118, 119].includes(cmd.code)) {
    return textArea(0);
  }

  if (cmd.code === 101) {
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>
          脸图文件
          <Input value={String(p[0] ?? "")} onChange={(e) => setP(0, e.target.value)} />
        </label>
        <label>
          脸图索引
          <Input type="number" value={Number(p[1] ?? 0)} onChange={(e) => setP(1, Number(e.target.value) || 0)} />
        </label>
        <label>
          背景 0窗1暗2透
          <Input type="number" value={Number(p[2] ?? 0)} onChange={(e) => setP(2, Number(e.target.value) || 0)} />
        </label>
        <label>
          位置 0上1中2下
          <Input type="number" value={Number(p[3] ?? 2)} onChange={(e) => setP(3, Number(e.target.value) || 0)} />
        </label>
        <label className="col-span-2">
          说话人(MZ)
          <Input value={String(p[4] ?? "")} onChange={(e) => setP(4, e.target.value)} />
        </label>
      </div>
    );
  }

  if (cmd.code === 102) {
    const choices = Array.isArray(p[0]) ? (p[0] as string[]).join("\n") : "";
    return (
      <div className="space-y-2 text-xs">
        <label className="block">
          选项（每行一个）
          <textarea
            className="mt-1 min-h-[60px] w-full rounded-lg border border-border p-2 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
            value={choices}
            onChange={(e) =>
              setP(
                0,
                e.target.value
                  .split(/\r?\n/)
                  .map((s) => s.trim())
                  .filter(Boolean)
              )
            }
          />
        </label>
        <label>
          取消类型 (-2分支 -1禁止 0..n)
          <Input type="number" value={Number(p[1] ?? -2)} onChange={(e) => setP(1, Number(e.target.value))} />
        </label>
      </div>
    );
  }

  if (cmd.code === 111) {
    const t = Number(p[0] ?? 0);
    return (
      <div className="space-y-2 text-xs">
        <label>
          条件类型
          <Select value={String(t)} onChange={(e) => setP(0, Number(e.target.value))}>
            <option value="0">开关</option>
            <option value="1">变量</option>
            <option value="2">独立开关</option>
            <option value="12">脚本</option>
          </Select>
        </label>
        {t === 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="number"
              className="w-20"
              value={Number(p[1] ?? 1)}
              onChange={(e) => setP(1, Number(e.target.value) || 1)}
            />
            <Button size="sm" variant="secondary" onClick={() => onOpenPicker("switch")}>
              选开关
            </Button>
            <Select value={String(p[2] ?? 0)} onChange={(e) => setP(2, Number(e.target.value))}>
              <option value="0">ON</option>
              <option value="1">OFF</option>
            </Select>
            <span className="text-muted-foreground">{named(sys?.switches, Number(p[1] ?? 1), "开关")}</span>
          </div>
        )}
        {t === 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="number"
              className="w-20"
              value={Number(p[1] ?? 1)}
              onChange={(e) => setP(1, Number(e.target.value) || 1)}
            />
            <Button size="sm" variant="secondary" onClick={() => onOpenPicker("variable")}>
              选变量
            </Button>
            <Select value={String(p[4] ?? 0)} onChange={(e) => setP(4, Number(e.target.value))}>
              <option value="0">＝</option>
              <option value="1">≥</option>
              <option value="2">≤</option>
              <option value="3">＞</option>
              <option value="4">＜</option>
              <option value="5">≠</option>
            </Select>
            <Input
              type="number"
              className="w-20"
              value={Number(p[3] ?? 0)}
              onChange={(e) => setP(3, Number(e.target.value) || 0)}
            />
          </div>
        )}
        {t === 12 && (
          <textarea
            className="min-h-[60px] w-full rounded-lg border border-border p-2 font-mono focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
            value={String(p[1] ?? "")}
            onChange={(e) => setP(1, e.target.value)}
          />
        )}
        {t === 2 && (
          <Select value={String(p[1] ?? "A")} onChange={(e) => setP(1, e.target.value)}>
            {["A", "B", "C", "D"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        )}
      </div>
    );
  }

  if (cmd.code === 117) {
    const id = Number(p[0] ?? 1);
    const ce = commons.find((c) => c.id === id);
    return (
      <div className="space-y-2 text-xs">
        <div className="flex gap-2">
          <Input type="number" className="w-24" value={id} onChange={(e) => setP(0, Number(e.target.value) || 1)} />
          <Button size="sm" variant="secondary" onClick={() => onOpenPicker("common")}>
            <ListTree className="h-3.5 w-3.5" /> 选择公共事件…
          </Button>
        </div>
        {ce && (
          <p className="rounded-lg bg-muted px-2 py-1.5 text-muted-foreground">
            当前：#{ce.id} <span className="font-medium text-card-foreground">{ce.name}</span>
          </p>
        )}
      </div>
    );
  }

  if (cmd.code === 121) {
    return (
      <div className="grid grid-cols-3 gap-2 text-xs">
        <label>
          起始开关
          <div className="mt-1 flex gap-1">
            <Input type="number" value={Number(p[0] ?? 1)} onChange={(e) => setP(0, Number(e.target.value) || 1)} />
            <Button size="sm" variant="outline" onClick={() => onOpenPicker("switch")}>
              选
            </Button>
          </div>
        </label>
        <label>
          结束开关
          <Input type="number" value={Number(p[1] ?? 1)} onChange={(e) => setP(1, Number(e.target.value) || 1)} />
        </label>
        <label>
          操作
          <Select value={String(p[2] ?? 0)} onChange={(e) => setP(2, Number(e.target.value))}>
            <option value="0">ON</option>
            <option value="1">OFF</option>
          </Select>
        </label>
        <p className="col-span-3 text-muted-foreground">{named(sys?.switches, Number(p[0] ?? 1), "开关")}</p>
      </div>
    );
  }

  if (cmd.code === 122) {
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>
          变量起
          <div className="mt-1 flex gap-1">
            <Input type="number" value={Number(p[0] ?? 1)} onChange={(e) => setP(0, Number(e.target.value) || 1)} />
            <Button size="sm" variant="outline" onClick={() => onOpenPicker("variable")}>
              选
            </Button>
          </div>
        </label>
        <label>
          变量止
          <Input type="number" value={Number(p[1] ?? 1)} onChange={(e) => setP(1, Number(e.target.value) || 1)} />
        </label>
        <label>
          运算 0设1+2-3*4/5%
          <Input type="number" value={Number(p[2] ?? 0)} onChange={(e) => setP(2, Number(e.target.value) || 0)} />
        </label>
        <label>
          操作数类型 0常数
          <Input type="number" value={Number(p[3] ?? 0)} onChange={(e) => setP(3, Number(e.target.value) || 0)} />
        </label>
        <label className="col-span-2">
          值
          <Input type="number" value={Number(p[4] ?? 0)} onChange={(e) => setP(4, Number(e.target.value) || 0)} />
        </label>
        <p className="col-span-2 text-muted-foreground">{named(sys?.variables, Number(p[0] ?? 1), "变量")}</p>
      </div>
    );
  }

  if (cmd.code === 123) {
    return (
      <div className="flex gap-2 text-xs">
        <Select value={String(p[0] ?? "A")} onChange={(e) => setP(0, e.target.value)}>
          {["A", "B", "C", "D"].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Select value={String(p[1] ?? 0)} onChange={(e) => setP(1, Number(e.target.value))}>
          <option value="0">ON</option>
          <option value="1">OFF</option>
        </Select>
      </div>
    );
  }

  if (cmd.code === 125) {
    // [op, operandType, value]
    return (
      <div className="grid grid-cols-3 gap-2 text-xs">
        <label>
          操作
          <Select value={String(p[0] ?? 0)} onChange={(e) => setP(0, Number(e.target.value))}>
            <option value="0">增加</option>
            <option value="1">减少</option>
          </Select>
        </label>
        <label>
          常数/变量
          <Select value={String(p[1] ?? 0)} onChange={(e) => setP(1, Number(e.target.value))}>
            <option value="0">常数</option>
            <option value="1">变量</option>
          </Select>
        </label>
        <label>
          数值
          <Input type="number" value={Number(p[2] ?? 0)} onChange={(e) => setP(2, Number(e.target.value) || 0)} />
        </label>
      </div>
    );
  }

  if (cmd.code === 126 || cmd.code === 127 || cmd.code === 128) {
    // [id, op, operandType, value, (includeEquip?)]
    const kind = cmd.code === 126 ? "item" : cmd.code === 127 ? "weapon" : "armor";
    const list =
      kind === "item" ? dataLists?.items : kind === "weapon" ? dataLists?.weapons : dataLists?.armors;
    const id = Number(p[0] ?? 1);
    const hit = (list || []).find((x) => x.id === id);
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="col-span-2">
          {kind === "item" ? "物品" : kind === "weapon" ? "武器" : "防具"} ID
          <div className="mt-1 flex gap-2">
            <Input type="number" className="w-24" value={id} onChange={(e) => setP(0, Number(e.target.value) || 1)} />
            <Button size="sm" variant="secondary" onClick={() => onOpenPicker(kind)}>
              选择…
            </Button>
          </div>
          {hit && (
            <p className="mt-1 rounded bg-muted px-2 py-1 text-muted-foreground">
              #{hit.id} <span className="font-medium">{hit.name}</span>
            </p>
          )}
        </label>
        <label>
          操作
          <Select value={String(p[1] ?? 0)} onChange={(e) => setP(1, Number(e.target.value))}>
            <option value="0">增加</option>
            <option value="1">减少</option>
          </Select>
        </label>
        <label>
          数量
          <Input type="number" value={Number(p[3] ?? 1)} onChange={(e) => setP(3, Number(e.target.value) || 1)} />
        </label>
        {cmd.code !== 126 && (
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={!!p[4]} onChange={(e) => setP(4, e.target.checked)} />
            包括装备中
          </label>
        )}
      </div>
    );
  }

  if (cmd.code === 201) {
    const mapId = Number(p[1] ?? 1);
    const m = maps.find((x) => x.id === mapId);
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="col-span-2">
          地图
          <div className="mt-1 flex gap-2">
            <Input type="number" className="w-24" value={mapId} onChange={(e) => setP(1, Number(e.target.value) || 1)} />
            <Button size="sm" variant="secondary" onClick={() => onOpenPicker("map")}>
              <MapIcon className="h-3.5 w-3.5" /> 选择地图…
            </Button>
          </div>
          {m && (
            <p className="mt-1 rounded bg-muted px-2 py-1">
              #{m.id} {m.name}
            </p>
          )}
        </label>
        <label>
          X
          <Input type="number" value={Number(p[2] ?? 0)} onChange={(e) => setP(2, Number(e.target.value) || 0)} />
        </label>
        <label>
          Y
          <Input type="number" value={Number(p[3] ?? 0)} onChange={(e) => setP(3, Number(e.target.value) || 0)} />
        </label>
        <label>
          方向 0保2下4左6右8上
          <Input type="number" value={Number(p[4] ?? 0)} onChange={(e) => setP(4, Number(e.target.value) || 0)} />
        </label>
        <label>
          淡入淡出 0黑1白2无
          <Input type="number" value={Number(p[5] ?? 0)} onChange={(e) => setP(5, Number(e.target.value) || 0)} />
        </label>
      </div>
    );
  }

  // 角色数据：311 HP / 312 MP / 315 EXP / 316 等级 / 326 TP 等
  if ([311, 312, 315, 316, 326].includes(cmd.code)) {
    const actorMode = Number(p[0] ?? 0);
    const actorId = Number(p[1] ?? 0);
    const op = Number(p[2] ?? 0);
    const opType = Number(p[3] ?? 0);
    const val = Number(p[4] ?? 0);
    const showLv = !!p[5];
    const isExpOrLv = cmd.code === 315 || cmd.code === 316;
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>
          角色指定
          <Select value={String(actorMode)} onChange={(e) => setP(0, Number(e.target.value))}>
            <option value="0">固定角色 / 全体</option>
            <option value="1">变量指定角色</option>
          </Select>
        </label>
        <label>
          {actorMode === 0 ? "角色 ID（0=全体）" : "变量 ID"}
          <Input type="number" value={actorId} onChange={(e) => setP(1, Number(e.target.value) || 0)} />
        </label>
        <label>
          操作
          <Select value={String(op)} onChange={(e) => setP(2, Number(e.target.value))}>
            <option value="0">增加</option>
            <option value="1">减少</option>
          </Select>
        </label>
        <label>
          操作数
          <Select value={String(opType)} onChange={(e) => setP(3, Number(e.target.value))}>
            <option value="0">常数</option>
            <option value="1">变量</option>
          </Select>
        </label>
        <label className="col-span-2">
          {opType === 0 ? "数值" : "变量 ID"}
          <Input type="number" value={val} onChange={(e) => setP(4, Number(e.target.value) || 0)} />
        </label>
        {isExpOrLv && (
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={showLv} onChange={(e) => setP(5, e.target.checked)} />
            显示升级信息
          </label>
        )}
        {cmd.code === 311 && (
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={!!p[5]} onChange={(e) => setP(5, e.target.checked)} />
            允许战斗不能
          </label>
        )}
      </div>
    );
  }

  if (cmd.code === 314) {
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>
          角色指定
          <Select value={String(p[0] ?? 0)} onChange={(e) => setP(0, Number(e.target.value))}>
            <option value="0">固定角色 / 全体</option>
            <option value="1">变量指定角色</option>
          </Select>
        </label>
        <label>
          {Number(p[0]) === 0 ? "角色 ID（0=全体）" : "变量 ID"}
          <Input
            type="number"
            value={Number(p[1] ?? 0)}
            onChange={(e) => setP(1, Number(e.target.value) || 0)}
          />
        </label>
      </div>
    );
  }

  if (cmd.code === 205) {
    return <MoveRouteEditor cmd={cmd} onChange={onChange} />;
  }

  if (cmd.code === 213) {
    const char = Number(p[0] ?? 0);
    const balloon = Number(p[1] ?? 1);
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>
          角色 (-1玩家 0本事件)
          <Input type="number" value={char} onChange={(e) => setP(0, Number(e.target.value))} />
        </label>
        <label>
          气球
          <Select value={String(balloon)} onChange={(e) => setP(1, Number(e.target.value))}>
            {BALLOON_ICONS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id}. {b.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="col-span-2 flex items-center gap-2">
          <input type="checkbox" checked={p[2] !== false} onChange={(e) => setP(2, e.target.checked)} />
          等待至播放结束
        </label>
      </div>
    );
  }

  if (cmd.code === 230) {
    return (
      <label className="block text-xs">
        等待帧数
        <Input type="number" value={Number(p[0] ?? 60)} onChange={(e) => setP(0, Number(e.target.value) || 0)} />
        <span className="mt-1 block text-[10px] text-muted-foreground">
          60 帧 ≈ 1 秒（默认 60FPS）
        </span>
      </label>
    );
  }

  if (cmd.code === 241 || cmd.code === 245 || cmd.code === 249 || cmd.code === 250) {
    const a = (p[0] as any) || { name: "", volume: 90, pitch: 100, pan: 0 };
    const isSE = cmd.code === 250;
    const isME = cmd.code === 249;
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="col-span-2">
          文件名
          <div className="mt-1 flex gap-2">
            <Input
              value={String(a.name || "")}
              onChange={(e) => setP(0, { ...a, name: e.target.value })}
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onOpenPicker(isSE || isME ? "audio-se" : "audio-bgm")}
            >
              选择…
            </Button>
          </div>
          {(isSE ? seList : bgmList).length > 0 && (
            <Select
              className="mt-1"
              value={String(a.name || "")}
              onChange={(e) => setP(0, { ...a, name: e.target.value })}
            >
              <option value="">（列表）</option>
              {(isSE ? seList : bgmList).map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name}
                </option>
              ))}
            </Select>
          )}
        </label>
        <label>
          音量
          <Input
            type="number"
            value={Number(a.volume ?? 90)}
            onChange={(e) => setP(0, { ...a, volume: Number(e.target.value) || 0 })}
          />
        </label>
        <label>
          音调
          <Input
            type="number"
            value={Number(a.pitch ?? 100)}
            onChange={(e) => setP(0, { ...a, pitch: Number(e.target.value) || 100 })}
          />
        </label>
        <label>
          声像
          <Input
            type="number"
            value={Number(a.pan ?? 0)}
            onChange={(e) => setP(0, { ...a, pan: Number(e.target.value) || 0 })}
          />
        </label>
      </div>
    );
  }

  if (cmd.code === 242 || cmd.code === 246) {
    return (
      <label className="block text-xs">
        淡出秒数
        <Input type="number" value={Number(p[0] ?? 3)} onChange={(e) => setP(0, Number(e.target.value) || 0)} />
      </label>
    );
  }

  if (cmd.code === 402) {
    return (
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>
          选项索引
          <Input type="number" value={Number(p[0] ?? 0)} onChange={(e) => setP(0, Number(e.target.value) || 0)} />
        </label>
        <label>
          选项文本
          <Input value={String(p[1] ?? "")} onChange={(e) => setP(1, e.target.value)} />
        </label>
      </div>
    );
  }

  if ([0, 221, 222, 411, 412, 404, 413, 214, 243, 244, 251, 351, 352, 353, 354, 115, 113].includes(cmd.code)) {
    return <p className="text-[11px] text-muted-foreground">该指令无参数。</p>;
  }

  if (cmd.code === 505) {
    return <p className="text-[11px] text-muted-foreground">移动路线续行，请编辑上方「设置移动路线」指令。</p>;
  }

  return (
    <label className="block text-[11px] text-muted-foreground">
      高级 JSON 参数（code {cmd.code}）：
      <textarea
        className="mt-1 min-h-[50px] w-full rounded border border-border p-1 font-mono text-[10px]"
        value={JSON.stringify(p)}
        onChange={(e) => {
          try {
            onChange({ ...cmd, parameters: JSON.parse(e.target.value) });
          } catch {
            /* ignore */
          }
        }}
      />
    </label>
  );
}

/** 移动路线编辑器：维护 list 并在保存时由 setCmd 同步 505 */
function MoveRouteEditor({
  cmd,
  onChange,
}: {
  cmd: EventCommandDTO;
  onChange: (c: EventCommandDTO) => void;
}) {
  const charId = Number(cmd.parameters?.[0] ?? -1);
  const route = (cmd.parameters?.[1] as any) || {
    list: [{ code: 0, parameters: [] }],
    repeat: false,
    skippable: false,
    wait: true,
  };
  const steps: { code: number; parameters?: unknown[] }[] = (route.list || []).filter(
    (s: any) => s && s.code !== 0
  );

  const commit = (next: {
    list: { code: number; parameters?: unknown[] }[];
    repeat: boolean;
    skippable: boolean;
    wait: boolean;
  }, char = charId) => {
    const list = [...next.list.filter((s) => s.code !== 0), { code: 0, parameters: [] }];
    onChange({
      ...cmd,
      parameters: [char, { ...next, list }],
    });
  };

  const addStep = (code: number, params: unknown[] = []) => {
    commit({
      list: [...steps, { code, parameters: params }],
      repeat: !!route.repeat,
      skippable: !!route.skippable,
      wait: route.wait !== false,
    });
  };

  const removeStep = (i: number) => {
    const list = steps.filter((_, idx) => idx !== i);
    commit({
      list,
      repeat: !!route.repeat,
      skippable: !!route.skippable,
      wait: route.wait !== false,
    });
  };

  return (
    <div className="space-y-2 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <label>
          角色 (-1玩家 0本事件 &gt;0事件ID)
          <Input
            type="number"
            value={charId}
            onChange={(e) =>
              commit(
                {
                  list: steps,
                  repeat: !!route.repeat,
                  skippable: !!route.skippable,
                  wait: route.wait !== false,
                },
                Number(e.target.value)
              )
            }
          />
        </label>
        <div className="flex flex-col justify-end gap-1">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={!!route.repeat}
              onChange={(e) =>
                commit({
                  list: steps,
                  repeat: e.target.checked,
                  skippable: !!route.skippable,
                  wait: route.wait !== false,
                })
              }
            />
            重复动作
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={!!route.skippable}
              onChange={(e) =>
                commit({
                  list: steps,
                  repeat: !!route.repeat,
                  skippable: e.target.checked,
                  wait: route.wait !== false,
                })
              }
            />
            无视阻碍
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={route.wait !== false}
              onChange={(e) =>
                commit({
                  list: steps,
                  repeat: !!route.repeat,
                  skippable: !!route.skippable,
                  wait: e.target.checked,
                })
              }
            />
            等待完成
          </label>
        </div>
      </div>

      <div className="rounded-lg border border-border">
        <div className="border-b border-border bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">
          路线步骤（将自动生成 505 续行）
        </div>
        <ul className="max-h-36 overflow-auto">
          {steps.length === 0 && (
            <li className="px-2 py-3 text-center text-muted-foreground">暂无步骤，从下方添加</li>
          )}
          {steps.map((s, i) => (
            <li
              key={i}
              className="flex items-center gap-2 border-b border-border px-2 py-1 hover:bg-muted"
            >
              <span className="flex-1 font-medium text-foreground">
                {ROUTE_STEP_LABEL[s.code] || `步骤${s.code}`}
              </span>
              {s.parameters && s.parameters.length > 0 && (
                <span className="max-w-[140px] truncate text-[10px] text-muted-foreground">
                  {s.code === 15
                    ? `${s.parameters[0] ?? 0} 帧`
                    : s.code === 45
                      ? String(s.parameters[0] ?? "")
                      : JSON.stringify(s.parameters)}
                </span>
              )}
              <button type="button" className="text-destructive" onClick={() => removeStep(i)}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <div className="mb-1 text-[11px] text-muted-foreground">添加步骤</div>
        <div className="flex max-h-28 flex-wrap gap-1 overflow-auto">
          {ROUTE_STEPS.filter((r) => r.code !== 0).map((r) => (
            <button
              key={r.code}
              type="button"
              className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] hover:border-primary/40 hover:bg-accent"
              onClick={() => addStep(r.code, r.params ? [...r.params] : [])}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 指令编辑弹窗：对话/注释/脚本续行合并为多行文本 */
function CommandEditorDialog({
  open,
  cmd,
  cmdIdx,
  list,
  commons,
  maps,
  sys,
  dataLists,
  bgmList,
  seList,
  onClose,
  onChangeList,
  onOpenPicker,
}: {
  open: boolean;
  cmd?: EventCommandDTO;
  cmdIdx: number;
  list: EventCommandDTO[];
  commons: CommonEventSummary[];
  maps: NamedID[];
  sys: SystemLists | null;
  dataLists: ProjectDataLists | null;
  bgmList: AudioFile[];
  seList: AudioFile[];
  onClose: () => void;
  onChangeList: (next: EventCommandDTO[], keepIdx?: number) => void;
  onOpenPicker: (
    type:
      | "switch"
      | "variable"
      | "item"
      | "map"
      | "common"
      | "weapon"
      | "armor"
      | "audio-bgm"
      | "audio-se"
  ) => void;
}) {
  if (!open || !cmd) return null;

  const contOf: Record<number, number> = { 101: 401, 108: 408, 355: 655, 105: 405 };
  const headFromCont = Object.entries(contOf).find(([, c]) => c === cmd.code);
  const headCode = contOf[cmd.code] ? cmd.code : headFromCont ? Number(headFromCont[0]) : cmd.code;
  const contCode = contOf[headCode];

  let headIdx = cmdIdx;
  if (contCode && cmd.code === contCode) {
    let i = cmdIdx;
    while (i > 0 && list[i].code === contCode) i--;
    if (list[i]?.code === headCode) headIdx = i;
  } else if (cmd.code === headCode) {
    headIdx = cmdIdx;
  }

  const isTextGroup = contCode != null && (cmd.code === headCode || cmd.code === contCode);

  if (isTextGroup && contCode) {
    const head = list[headIdx];
    const lines: string[] = [];
    let endIdx = headIdx + 1;
    if (headCode === 101) {
      let i = headIdx + 1;
      while (i < list.length && list[i].code === contCode) {
        lines.push(String(list[i].parameters?.[0] ?? ""));
        i++;
      }
      endIdx = i;
      if (!lines.length) lines.push("");
    } else {
      lines.push(String(head.parameters?.[0] ?? ""));
      let i = headIdx + 1;
      while (i < list.length && list[i].code === contCode) {
        lines.push(String(list[i].parameters?.[0] ?? ""));
        i++;
      }
      endIdx = i;
    }

    const title =
      headCode === 101 ? "显示文字" : headCode === 108 ? "注释" : headCode === 355 ? "脚本" : cmdLabel(headCode);

    const applyLines = (textValue: string) => {
      const newLines = textValue.split(/\r?\n/);
      const next = [...list];
      next.splice(headIdx, endIdx - headIdx);
      if (headCode === 101) {
        const headCmd = { ...head, parameters: [...(head.parameters || [])] };
        const body =
          newLines.length === 0
            ? [{ code: contCode, indent: head.indent || 0, parameters: [""] }]
            : newLines.map((line) => ({
                code: contCode,
                indent: head.indent || 0,
                parameters: [line],
              }));
        next.splice(headIdx, 0, headCmd, ...body);
      } else {
        const arr = newLines.length ? newLines : [""];
        const [first, ...rest] = arr;
        const headCmd = { ...head, parameters: [first] };
        const conts = rest.map((line) => ({
          code: contCode,
          indent: head.indent || 0,
          parameters: [line],
        }));
        next.splice(headIdx, 0, headCmd, ...conts);
      }
      onChangeList(next, headIdx);
    };

    const setHeadParam = (idx: number, v: unknown) => {
      const p = [...(head.parameters || [])];
      while (p.length <= idx) p.push(idx === 3 ? 2 : 0);
      p[idx] = v;
      const next = [...list];
      next[headIdx] = { ...head, parameters: p };
      onChangeList(next, headIdx);
    };

    return (
      <Dialog open={open} onClose={onClose} title={`编辑指令 · ${title}`} wide>
        <div className="space-y-3">
          {headCode === 101 && (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label>
                脸图文件
                <Input value={String(head.parameters?.[0] ?? "")} onChange={(e) => setHeadParam(0, e.target.value)} />
              </label>
              <label>
                脸图索引
                <Input
                  type="number"
                  value={Number(head.parameters?.[1] ?? 0)}
                  onChange={(e) => setHeadParam(1, Number(e.target.value) || 0)}
                />
              </label>
              <label>
                背景 (0窗1暗2透)
                <Input
                  type="number"
                  value={Number(head.parameters?.[2] ?? 0)}
                  onChange={(e) => setHeadParam(2, Number(e.target.value) || 0)}
                />
              </label>
              <label>
                位置 (0上1中2下)
                <Input
                  type="number"
                  value={Number(head.parameters?.[3] ?? 2)}
                  onChange={(e) => setHeadParam(3, Number(e.target.value) || 0)}
                />
              </label>
              <label className="col-span-2">
                说话人 (MZ)
                <Input value={String(head.parameters?.[4] ?? "")} onChange={(e) => setHeadParam(4, e.target.value)} />
              </label>
            </div>
          )}
          <label className="block text-xs text-muted-foreground">
            {headCode === 101 ? "对话内容（每行一条续行）" : "内容（每行一条续行）"}
            <textarea
              className="mt-1 min-h-[180px] w-full rounded-lg border border-border p-3 font-mono text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
              value={lines.join("\n")}
              onChange={(e) => applyLines(e.target.value)}
              autoFocus
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>完成</Button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} title={`编辑指令 · ${cmdLabel(cmd.code)} (${cmd.code})`} wide>
      <div className="space-y-3">
        <CommandFields
          cmd={cmd}
          commons={commons}
          maps={maps}
          sys={sys}
          dataLists={dataLists}
          bgmList={bgmList}
          seList={seList}
          onChange={(c) => {
            const next = [...list];
            next[cmdIdx] = c;
            if (c.code === 205) {
              let end = cmdIdx + 1;
              while (end < next.length && next[end].code === 505) end++;
              const conts = expandMoveRoute505(c);
              next.splice(cmdIdx, end - cmdIdx, c, ...conts);
            }
            onChangeList(next, cmdIdx);
          }}
          onOpenPicker={onOpenPicker}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>完成</Button>
        </div>
      </div>
    </Dialog>
  );
}

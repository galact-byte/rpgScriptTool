import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { formatLocation, kindBadgeClass, kindLabel, cn } from "@/lib/utils";
import { ClipboardService, IndexService } from "../../bindings/rpgScriptTool/internal/service";
import type { VariableCall, VariableSummary } from "../../bindings/rpgScriptTool/internal/model/models";
import { ChevronDown, ChevronRight, History } from "lucide-react";

type Props = {
  variable: VariableSummary | null;
  open: boolean;
  onClose: () => void;
  onRenamed?: (oldName: string, newName: string) => void;
};

type TraceTab = "map" | "common" | "js";

export function VariableDialog({ variable, open, onClose, onRenamed }: Props) {
  const toast = useToast();
  const [traces, setTraces] = useState<VariableCall[]>([]);
  const [loading, setLoading] = useState(false);
  const [op, setOp] = useState("set");
  const [value, setValue] = useState("1");
  const [cmpOp, setCmpOp] = useState("==");
  const [tab, setTab] = useState<"script" | "event">("script");
  const [traceTab, setTraceTab] = useState<TraceTab>("map");
  const [renameTo, setRenameTo] = useState("");
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    if (!open || !variable) return;
    setLoading(true);
    setRenameTo(variable.name);
    setTraceTab("map");
    IndexService.GetVariableTraces(variable.name)
      .then((list) => setTraces((list as VariableCall[]) || []))
      .catch((e) => toast.push(String(e), "err"))
      .finally(() => setLoading(false));
  }, [open, variable?.name]);

  const groups = useMemo(() => {
    const map: VariableCall[] = [];
    const common: VariableCall[] = [];
    const js: VariableCall[] = [];
    for (const t of traces) {
      if (t.sourceType === "map") map.push(t);
      else if (t.sourceType === "common") common.push(t);
      else js.push(t);
    }
    return { map, common, js };
  }, [traces]);

  // 地图内再按 地图名 分组；公共事件按事件名；JS 按文件
  const nested = useMemo(() => {
    if (traceTab === "map") return nestBy(groups.map, (c) => c.mapName || `Map${c.mapId}` || "未知地图");
    if (traceTab === "common") return nestBy(groups.common, (c) => c.eventName || `公共事件#${c.eventId}`);
    return nestBy(groups.js, (c) => c.filePath || "未知文件");
  }, [groups, traceTab]);

  if (!variable) return null;
  const name = variable.name;
  const history = variable.previousNames || [];
  const [command, setCommand] = useState('脚本');
  const type = tab === 'script' ? '脚本' : command;
  const comparison = type !== '脚本';
  const argument = value.trim() || (comparison ? '1' : '0');
  const read = `$hypmod.get("${name}")`;
  const preview = type === 'TE 注释' ? `\\TE{\\hyp[${name}] ${cmpOp} ${argument}}`
    : comparison ? `${read} ${cmpOp} ${argument}`
    : op === 'get' ? read : `$hypmod.${op}("${name}", ${argument})`;

  const activeCount =
    traceTab === "map" ? groups.map.length : traceTab === "common" ? groups.common.length : groups.js.length;

  const copyScript = async () => {
    try {
      const s = await ClipboardService.CopyScript(op, name, argument);
      toast.push(`已复制：${s}`);
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const injectScript = async () => {
    try {
      await ClipboardService.InjectScriptEvent(op, name, argument);
      toast.push("注入成功，请在 RM 事件窗口中 Ctrl+V 粘贴");
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const injectCond = async () => {
    try {
      await ClipboardService.InjectConditionEvent(name, cmpOp, argument);
      toast.push("注入成功，请在 RM 事件窗口中 Ctrl+V 粘贴");
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const injectTE = async () => {
    try {
      await ClipboardService.InjectTEComment(name, cmpOp, argument);
      toast.push("注入成功，请在 RM 事件窗口中 Ctrl+V 粘贴");
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const copyLoc = async (c: VariableCall) => {
    const text = formatLocation(c as any);
    try {
      await ClipboardService.CopyText(text);
      toast.push("已复制位置描述");
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const doRename = async () => {
    const next = renameTo.trim();
    if (!next || next === name) {
      toast.push("请输入不同的新名称", "err");
      return;
    }
    setRenaming(true);
    try {
      const res: any = await IndexService.RenameVariable(name, next);
      const snap = res.snapshotId ? ` · 快照 #${res.snapshotId}` : "";
      const files = res.filesChanged ? ` · 写回 ${res.filesChanged} 文件` : "";
      toast.push(`已重命名：${res.oldName} → ${res.newName}${files}${snap}`);
      onRenamed?.(name, next);
      onClose();
    } catch (e) {
      toast.push(String(e), "err");
    } finally {
      setRenaming(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={`变量：${name}`} wide>
      <div className="grid gap-5 lg:grid-cols-2">
        {/* 左：调用追踪（分组 Tab） */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-card-foreground">调用溯源</h3>
            <span className="text-xs text-muted-foreground">{traces.length} 处引用</span>
          </div>

          {history.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-50/80 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <History className="h-3.5 w-3.5 shrink-0" />
              <span className="font-medium">曾用名：</span>
              {history.map((h) => (
                <Badge key={h} className="border-amber-300/50 dark:border-amber-700 bg-card text-amber-700 dark:text-amber-300">
                  {h}
                </Badge>
              ))}
            </div>
          )}

          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {(
              [
                ["map", "地图事件", groups.map.length],
                ["common", "公共事件", groups.common.length],
                ["js", "脚本 JS", groups.js.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                onClick={() => setTraceTab(key)}
                className={cn(
                  "flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition",
                  traceTab === key
                    ? "bg-card text-primary shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
                <span className="ml-1 tabular-nums opacity-70">{count}</span>
              </button>
            ))}
          </div>

          {loading ? (
            <p className="text-sm text-muted-foreground">加载中…</p>
          ) : activeCount === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              该分类下暂无调用
            </p>
          ) : (
            <div className="max-h-[48vh] space-y-2 overflow-auto pr-1">
              {nested.map((g) => (
                <CollapsibleGroup key={g.key} title={g.key} count={g.items.length}>
                  <ul className="space-y-2 pt-1">
                    {g.items.map((c, i) => (
                      <li
                        key={i}
                        className="cursor-pointer rounded-xl border border-border bg-card p-3 transition hover:border-primary/30 hover:shadow-sm"
                        onDoubleClick={() => copyLoc(c)}
                        title="双击复制位置"
                      >
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <Badge className={kindBadgeClass(String(c.kind))}>
                            {kindLabel(String(c.kind))}
                          </Badge>
                          {(c.operator || c.value) && (
                            <span className="text-xs text-muted-foreground">
                              {c.operator} {c.value}
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-foreground">
                          {formatLocation(c as any)}
                        </p>
                        <div className="flex gap-2" onDoubleClick={e => e.stopPropagation()}>
                          <Button size="sm" variant="ghost" onClick={() => copyLoc(c)}>复制位置</Button>
                          {c.raw && <Button size="sm" variant="ghost" onClick={() => ClipboardService.CopyText(c.raw).then(() => toast.push('已复制原文')).catch(e => toast.push(String(e), 'err'))}>复制原文</Button>}
                        </div>
                        {c.raw && (
                          <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{c.raw}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </CollapsibleGroup>
              ))}
            </div>
          )}
        </div>

        {/* 右：命令生成 + 重命名 */}
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">重命名</h4>
            <div className="flex gap-2">
              <Input value={renameTo} onChange={(e) => setRenameTo(e.target.value)} />
              <Button className="shrink-0" size="sm" variant="secondary" disabled={renaming} onClick={doRename}>
                {renaming ? "…" : "应用"}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              将改写工程源文件中 $hypmod / TE 里的变量名，自动建立快照可回退；并同步索引与曾用名历史。
            </p>
          </div>

          <div className="space-y-4 rounded-xl border border-border bg-muted/70 p-4">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={tab === "script" ? "default" : "outline"}
                onClick={() => setTab("script")}
              >
                纯文本脚本
              </Button>
              <Button
                size="sm"
                variant={tab === "event" ? "default" : "outline"}
                onClick={() => setTab("event")}
              >
                事件命令块
              </Button>
            </div>

            {tab === 'event' && <div className="flex flex-wrap gap-2">
              {['脚本','条件分支','TE 注释'].map(kind => <Button key={kind} aria-pressed={kind===type} variant={kind===type?'secondary':'outline'} onClick={()=>setCommand(kind)}>{kind}</Button>)}
            </div>}
            <div className="grid grid-cols-2 gap-3">
              {!comparison && <label className="space-y-1 text-xs text-muted-foreground">
                操作
                <Select value={op} onChange={(e) => setOp(e.target.value)}>
                  <option value="set">Set</option>
                  <option value="get">Get</option>
                  <option value="add">Add</option>
                </Select>
              </label>}
              {comparison && <label className="space-y-1 text-xs text-muted-foreground">
                比较符
                <Select value={cmpOp} onChange={(e) => setCmpOp(e.target.value)}>
                  {["==", "!=", ">=", "<=", ">", "<"].map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </Select>
              </label>}
              {(comparison || op !== 'get') && <label className="space-y-1 text-xs text-muted-foreground">
                数值 / 参数
                <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={comparison ? '1' : '0'} />
              </label>}
            </div>

            <div className="rounded-lg border border-border bg-card p-3 font-mono text-xs text-foreground break-all">
              {preview}{tab === 'event' && !comparison ? ';' : ''}
            </div>

            {tab === "script" ? (
              <Button className="w-full" onClick={copyScript}>
                复制纯文本脚本
              </Button>
            ) : (
              <div className="grid gap-2">
                {type === '脚本' && <Button onClick={injectScript}>注入脚本命令 (Code 355)</Button>}
                {type === '条件分支' && <Button onClick={injectCond}>注入条件分支 (Code 111)</Button>}
                {type === 'TE 注释' && <Button onClick={injectTE}>注入 TE 注释开关 (Code 108)</Button>}
              </div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function nestBy(items: VariableCall[], keyFn: (c: VariableCall) => string) {
  const map = new Map<string, VariableCall[]>();
  for (const it of items) {
    const k = keyFn(it) || "未命名";
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(it);
  }
  return Array.from(map.entries())
    .map(([key, list]) => ({ key, items: list }))
    .sort((a, b) => b.items.length - a.items.length || a.key.localeCompare(b.key, "zh"));
}

function CollapsibleGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-xl border border-border bg-muted/50">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-foreground"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <span className="flex-1 truncate">{title}</span>
        <span className="tabular-nums text-muted-foreground">{count}</span>
      </button>
      {open && <div className="px-2 pb-2">{children}</div>}
    </div>
  );
}

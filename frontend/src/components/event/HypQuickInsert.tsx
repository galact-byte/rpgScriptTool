import { useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { IndexService } from "../../../bindings/rpgScriptTool/internal/service";
import type { VariableSummary } from "../../../bindings/rpgScriptTool/internal/model/models";
import type { EventCommandDTO } from "../../../bindings/rpgScriptTool/internal/model/models";
import {
  buildHypScriptLines,
  buildScriptCommands,
  buildTEComment,
} from "./commandCatalog";
import { Search, Plus, Trash2 } from "lucide-react";

type Row = {
  id: string;
  name: string;
  op: "set" | "get" | "add";
  value: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** 默认模式：script | te */
  mode?: "script" | "te";
  onInsert: (cmds: EventCommandDTO[]) => void;
};

export function HypQuickInsert({ open, onClose, mode: initMode = "script", onInsert }: Props) {
  const [mode, setMode] = useState<"script" | "te">(initMode);
  const [vars, setVars] = useState<VariableSummary[]>([]);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([
    { id: "1", name: "", op: "set", value: "1" },
  ]);
  const [teOp, setTeOp] = useState("==");
  const [teValue, setTeValue] = useState("1");
  const [teName, setTeName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(initMode);
    setLoading(true);
    IndexService.ListVariablesPage("", 1, 5000)
      .then((page: any) => {
        setVars((page?.items as VariableSummary[]) || []);
      })
      .catch(() => setVars([]))
      .finally(() => setLoading(false));
  }, [open, initMode]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return vars;
    return vars.filter((v) => v.name.toLowerCase().includes(s));
  }, [vars, q]);

  const addRow = (name?: string) => {
    setRows((r) => [
      ...r,
      {
        id: String(Date.now() + Math.random()),
        name: name || "",
        op: "set",
        value: "1",
      },
    ]);
  };

  const pickVar = (name: string) => {
    if (mode === "te") {
      setTeName(name);
      return;
    }
    setRows((prev) => {
      const empty = prev.find((x) => !x.name);
      if (empty) {
        return prev.map((x) => (x.id === empty.id ? { ...x, name } : x));
      }
      return [
        ...prev,
        { id: String(Date.now() + Math.random()), name, op: "set" as const, value: "1" },
      ];
    });
  };

  const previewLines =
    mode === "script"
      ? buildHypScriptLines(
          rows
            .filter((r) => r.name.trim())
            .map((r) => ({ name: r.name.trim(), op: r.op, value: r.value }))
        )
      : teName.trim()
        ? [`\\TE{\\hyp[${teName.trim()}] ${teOp} ${(teValue || "1").trim()}}`]
        : [];

  const confirm = () => {
    if (mode === "script") {
      const lines = buildHypScriptLines(
        rows
          .filter((r) => r.name.trim())
          .map((r) => ({ name: r.name.trim(), op: r.op, value: r.value }))
      );
      if (!lines.length) return;
      onInsert(buildScriptCommands(lines));
    } else {
      if (!teName.trim()) return;
      onInsert(buildTEComment(teName, teOp, teValue));
    }
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="自定义 hyp 快捷指令"
      wide
      footer={
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] text-muted-foreground">
            脚本多行用 ; 结尾并以换行拆分续行 · TE 写入注释指令
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button size="sm" onClick={confirm} disabled={!previewLines.length}>
              插入到事件页
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex h-[min(70vh,560px)] flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={mode === "script" ? "default" : "outline"}
            onClick={() => setMode("script")}
          >
            hyp 脚本 (set/get)
          </Button>
          <Button
            size="sm"
            variant={mode === "te" ? "default" : "outline"}
            onClick={() => setMode("te")}
          >
            TE 判断注释
          </Button>
        </div>

        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-2">
          {/* 变量表 */}
          <div className="flex min-h-0 flex-col rounded-xl border border-border">
            <div className="border-b border-border px-3 py-2 text-xs font-semibold text-muted-foreground">
              全局 hyp 变量表 {loading ? "…" : `(${vars.length})`}
            </div>
            <div className="relative border-b border-border p-2">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 pl-8 text-xs"
                placeholder="搜索变量名…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <ul className="min-h-0 flex-1 overflow-auto">
              {filtered.map((v) => (
                <li key={v.name}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between border-b border-border/60 px-3 py-1.5 text-left text-xs hover:bg-muted"
                    onClick={() => pickVar(v.name)}
                  >
                    <span className="truncate font-medium text-card-foreground">{v.name}</span>
                    <span className="text-[10px] text-muted-foreground">{v.callCount}</span>
                  </button>
                </li>
              ))}
              {!filtered.length && (
                <li className="p-4 text-center text-xs text-muted-foreground">
                  {loading ? "加载中…" : "无变量，请先扫描或手工登记"}
                </li>
              )}
            </ul>
          </div>

          {/* 配置区 */}
          <div className="flex min-h-0 flex-col gap-2">
            {mode === "script" ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">
                    将插入的脚本行（可多条）
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => addRow()}>
                    <Plus className="h-3.5 w-3.5" /> 添加行
                  </Button>
                </div>
                <ul className="min-h-0 flex-1 space-y-2 overflow-auto">
                  {rows.map((r) => (
                    <li
                      key={r.id}
                      className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-1.5 rounded-lg border border-border bg-muted/40 p-2"
                    >
                      <Input
                        className="h-8 text-xs"
                        placeholder="变量名"
                        value={r.name}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x))
                          )
                        }
                      />
                      <Select
                        className="h-8 w-[72px] text-xs"
                        value={r.op}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.id === r.id
                                ? { ...x, op: e.target.value as Row["op"] }
                                : x
                            )
                          )
                        }
                      >
                        <option value="set">set</option>
                        <option value="get">get</option>
                        <option value="add">add</option>
                      </Select>
                      <Input
                        className="h-8 w-16 text-xs"
                        placeholder="值"
                        disabled={r.op === "get"}
                        value={r.value}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x))
                          )
                        }
                      />
                      <button
                        type="button"
                        className="text-destructive"
                        disabled={rows.length <= 1}
                        onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="space-y-2 rounded-xl border border-border p-3">
                <label className="block text-xs">
                  变量名（从左侧点选，或手输）
                  <Input
                    className="mt-1"
                    value={teName}
                    onChange={(e) => setTeName(e.target.value)}
                    placeholder="hyp 变量名"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs">
                    运算符
                    <Select className="mt-1" value={teOp} onChange={(e) => setTeOp(e.target.value)}>
                      {["==", "!=", ">=", "<=", ">", "<"].map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="block text-xs">
                    比较值
                    <Input
                      className="mt-1"
                      value={teValue}
                      onChange={(e) => setTeValue(e.target.value)}
                      placeholder="1"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-border bg-[#1e2433] p-3">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                预览
              </div>
              <pre className={cn("max-h-28 overflow-auto font-mono text-[11px] text-emerald-300/90")}>
                {previewLines.length ? previewLines.join("\n") : "（请选择变量并配置）"}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

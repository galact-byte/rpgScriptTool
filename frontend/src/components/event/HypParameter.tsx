import { useState } from "react";
import { Code, FileText, GitBranch, SlidersHorizontal, AlertCircle } from "lucide-react";
import type { EventCommandDTO } from "../../../bindings/rpgScriptTool/internal/model/models";
import { Dialog } from "../ui/Dialog";
import { Input, Select } from "../ui/Input";
import { Button } from "../ui/Button";
import { cn } from "@/lib/utils";

const operators: Record<string, string> = {
  "==": "等于",
  "!=": "不等于",
  ">": "大于",
  "<": "小于",
  ">=": "大于等于",
  "<=": "小于等于",
  set: "设为",
  add: "增加",
};

export function parameter(cmd: EventCommandDTO) {
  const slot = cmd.code === 111 ? 1 : 0;
  const raw = cmd.parameters?.[slot];
  if (typeof raw !== "string") return;
  const script = cmd.code === 355 || cmd.code === 655;
  const te = cmd.code === 108 || cmd.code === 408;
  const match = script
    ? raw.match(/^(\s*\$hypmod\.)(set|add)(\("[^"\\\r\n]+",\s*)(-?\d+(?:\.\d+)?)(\);?\s*)$/)
    : te
      ? raw.match(/^(\s*\\TE\{\\hyp\[[^\]\r\n]+\]\s*)(==|!=|>=|<=|>|<)(\s*)(-?\d+(?:\.\d+)?)(\}\s*)$/)
      : cmd.code === 111 && cmd.parameters?.[0] === 12
        ? raw.match(
            /^(\s*\$hypmod\.get\("[^"\\\r\n]+"\)\s*)(==|!=|>=|<=|>|<)(\s*)(-?\d+(?:\.\d+)?)(\s*)$/
          )
        : null;
  if (!match) return;
  const [, prefix, op, space, value, end] = match;
  const name = te
    ? prefix.slice(prefix.indexOf("[") + 1, prefix.lastIndexOf("]"))
    : (script ? space : prefix).split('"')[1];
  return {
    raw,
    slot,
    script,
    te,
    name,
    op,
    value,
    label: `${name} ${operators[op]} ${value}`,
    format: (operation: string, number: string) => prefix + operation + space + number + end,
  };
}

type Param = NonNullable<ReturnType<typeof parameter>>;

export function HypParameter({
  data,
  cancel,
  apply,
}: {
  data: Param;
  cancel: () => void;
  apply: (raw: string) => void;
}) {
  const [op, setOp] = useState(data.op);
  const [value, setValue] = useState(data.value);
  const [raw, setRaw] = useState<string | null>(null);
  const valid =
    raw !== null
      ? !!raw.trim()
      : /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value));

  const previewText = raw !== null ? raw : valid ? data.format(op, value).trim() : "";
  const TypeIcon = data.te ? FileText : data.script ? Code : GitBranch;
  const typeLabel = data.te ? "TE 判断" : data.script ? "脚本赋值" : "条件分支";
  const badgeStyle = data.te
    ? "bg-teal-500/12 text-teal-700 border-teal-500/25 dark:text-teal-300"
    : data.script
      ? "bg-indigo-500/12 text-indigo-700 border-indigo-500/25 dark:text-indigo-300"
      : "bg-violet-500/12 text-violet-700 border-violet-500/25 dark:text-violet-300";

  return (
    <Dialog
      open
      title={data.name}
      onClose={cancel}
      footer={
        <div className="flex items-center justify-between gap-2">
          <div>
            {raw === null ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground"
                disabled={!valid}
                onClick={() => setRaw(data.format(op, value))}
              >
                <Code className="h-3.5 w-3.5" />
                编辑原文
              </Button>
            ) : (
              raw === data.format(op, value) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setRaw(null)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  返回可视化参数
                </Button>
              )
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="md" onClick={cancel}>
              取消
            </Button>
            <Button size="md" disabled={!valid} onClick={() => apply(raw ?? data.format(op, value))}>
              应用到草稿
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* 顶部原指令信息卡 */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/45 px-3.5 py-2.5">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold",
              badgeStyle
            )}
          >
            <TypeIcon className="h-3.5 w-3.5" />
            {typeLabel}
          </span>
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="shrink-0 text-muted-foreground">原指令</span>
            <span className="truncate rounded-md bg-card px-2 py-1 font-mono font-semibold text-foreground border border-border/70">
              {operators[data.op]} {data.value}
            </span>
          </div>
        </div>

        {/* 主编辑区 */}
        {raw === null ? (
          <div className="space-y-3">
            <div className="grid grid-cols-[148px_minmax(0,1fr)] gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground">
                  {data.script ? "操作方式" : "判断条件"}
                </label>
                <Select
                  className="h-10"
                  aria-label="操作"
                  value={op}
                  onChange={(e) => setOp(e.target.value)}
                >
                  {Object.entries(operators)
                    .filter(([key]) => data.script === (key === "set" || key === "add"))
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-muted-foreground">
                  {data.script ? "目标数值" : "比较数值"}
                </label>
                <Input
                  className="h-10 font-mono text-base font-semibold tabular-nums"
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  aria-label={data.script ? "数值" : "比较值"}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && valid) {
                      e.preventDefault();
                      e.stopPropagation();
                      apply(data.format(op, value));
                    }
                  }}
                />
              </div>
            </div>

            {previewText && (
              <div className="rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5">
                <div className="mb-1 text-[11px] font-semibold text-muted-foreground">生成脚本预览</div>
                <code className="block break-all font-mono text-xs text-foreground">{previewText}</code>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-muted-foreground">指令原文</label>
            <textarea
              className="w-full rounded-xl border border-input bg-card p-3 font-mono text-xs leading-relaxed text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
              rows={4}
              aria-label="指令原文"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
          </div>
        )}

        {!valid && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs font-medium text-danger-fg"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{raw === null ? "请输入有效的数字。" : "指令原文不能为空。"}</span>
          </div>
        )}
      </div>
    </Dialog>
  );
}

import { useState } from "react";
import type { EventCommandDTO } from "../../../bindings/rpgScriptTool/internal/model/models";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/Button";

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
            /^(\s*\$hypmod\.get\("[^"\\\r\n]+"\)\s*)(==|!=|>=|<=|>|<)(\s*)(-?\d+(?:\.\d+)?)(\s*)$/,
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
  return (
    <Dialog open title={data.name} onClose={cancel}>
      <div className="parameter-panel">
        <div className="parameter-original"><strong>{data.te ? 'TE 判断' : data.script ? '脚本' : '条件分支'}</strong>
          <span>原指令</span><b>{operators[data.op]} {data.value}</b>
        </div>
        {raw === null ? (
          <div className="parameter-fields">
            <span>{data.script ? '新操作' : '新条件'}</span>
            <select
              className="rounded-md border bg-card p-3"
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
            </select>
            <input
              className="min-w-0 flex-1 rounded-md border bg-card p-3 text-lg"
              autoFocus
              onFocus={(e) => e.target.select()}
              aria-label={data.script ? "数值" : "比较值"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && valid) {
                  e.preventDefault(); e.stopPropagation(); apply(data.format(op, value));
                }
              }}
            />
          </div>
        ) : (
          <textarea
            className="w-full rounded-md border bg-card p-3 font-mono"
            rows={4}
            aria-label="指令原文"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        )}
        {!valid && <p role="alert">{raw === null ? "请输入有效数字。" : "指令不能为空。"}</p>}
        <div className="flex justify-end gap-2">
          {raw === null ? (
            <Button variant="ghost" className="mr-auto" disabled={!valid} onClick={() => setRaw(data.format(op, value))}>编辑原文</Button>
          ) : raw === data.format(op, value) && (
            <Button variant="ghost" className="mr-auto" onClick={() => setRaw(null)}>返回参数</Button>
          )}
          <Button variant="outline" onClick={cancel}>
            取消
          </Button>
          <Button disabled={!valid} onClick={() => apply(raw ?? data.format(op, value))}>
            应用到草稿
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

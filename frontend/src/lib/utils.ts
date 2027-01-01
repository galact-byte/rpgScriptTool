import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case "script_set":
      return "Set 赋值";
    case "script_get":
      return "Get 读取";
    case "script_add":
      return "Add 累加";
    case "condition":
      return "条件分支";
    case "te_switch":
      return "TE 判断";
    case "js_source":
      return "JS 源码";
    default:
      return kind;
  }
}

export function kindBadgeClass(kind: string): string {
  switch (kind) {
    case "script_set":
      return "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/12 dark:text-amber-300";
    case "script_add":
      return "border-orange-500/30 bg-orange-500/12 text-orange-700 dark:border-orange-400/30 dark:bg-orange-400/12 dark:text-orange-300";
    case "script_get":
      return "border-sky-500/30 bg-sky-500/12 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/12 dark:text-sky-300";
    case "condition":
      return "border-fuchsia-500/30 bg-fuchsia-500/12 text-fuchsia-700 dark:border-fuchsia-400/30 dark:bg-fuchsia-400/12 dark:text-fuchsia-300";
    case "te_switch":
      return "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/12 dark:text-emerald-300";
    case "js_source":
      return "border-indigo-500/30 bg-indigo-500/12 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/12 dark:text-indigo-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

export function formatLocation(c: {
  sourceType: string;
  mapName?: string;
  mapId?: number;
  eventName?: string;
  eventId?: number;
  pageIndex?: number;
  lineNo?: number;
  filePath?: string;
}): string {
  if (c.sourceType === "map") {
    return `${c.mapName || `地图 #${c.mapId}`} › ${c.eventName || `事件 #${c.eventId}`} · 第 ${
      (c.pageIndex ?? 0) + 1
    } 页 第 ${c.lineNo} 行`;
  }
  if (c.sourceType === "common") {
    return `公共事件 · ${c.eventName || `#${c.eventId}`} · 第 ${c.lineNo} 行`;
  }
  return `${c.filePath} · 第 ${c.lineNo} 行`;
}

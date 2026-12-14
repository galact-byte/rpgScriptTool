import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case "script_set":
      return "Set";
    case "script_get":
      return "Get";
    case "script_add":
      return "Add";
    case "condition":
      return "条件分支";
    case "te_switch":
      return "TE 开关";
    case "js_source":
      return "JS";
    default:
      return kind;
  }
}

export function kindBadgeClass(kind: string): string {
  switch (kind) {
    case "script_set":
    case "script_get":
    case "script_add":
      return "border-violet-200 bg-violet-100 text-violet-700 dark:border-violet-800 dark:bg-violet-950/80 dark:text-violet-300";
    case "condition":
      return "border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300";
    case "te_switch":
      return "border-blue-200 bg-blue-100 text-blue-700 dark:border-blue-800 dark:bg-blue-950/80 dark:text-blue-300";
    case "js_source":
      return "border-orange-200 bg-orange-100 text-orange-700 dark:border-orange-800 dark:bg-orange-950/80 dark:text-orange-300";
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
    return `地图：[${c.mapName || c.mapId}] → 事件：[${c.eventName || "?"} (ID: ${c.eventId})] → 页 ${
      (c.pageIndex ?? 0) + 1
    } → 行 ${c.lineNo}`;
  }
  if (c.sourceType === "common") {
    return `公共事件：[${c.eventName || "?"} (ID: ${c.eventId})] → 行 ${c.lineNo}`;
  }
  return `文件：${c.filePath} → 第 ${c.lineNo} 行`;
}

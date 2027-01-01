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
      return "border-rose-200 bg-rose-100 text-rose-800 dark:border-rose-900 dark:bg-rose-950/70 dark:text-rose-200";
    case "condition":
      return "border-teal-200 bg-teal-100 text-teal-800 dark:border-teal-800 dark:bg-teal-950/70 dark:text-teal-200";
    case "te_switch":
      return "border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-200";
    case "js_source":
      return "border-orange-200 bg-orange-100 text-orange-800 dark:border-orange-900 dark:bg-orange-950/70 dark:text-orange-200";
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

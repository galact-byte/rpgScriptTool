import { useEffect, useState } from "react";
import { Events } from "@wailsio/runtime";
import { Activity, Eye, Loader2 } from "lucide-react";
import { ScanService } from "../../bindings/rpgScriptTool/internal/service";
import type { ScanDoneEvent, ScanProgressEvent } from "../../bindings/rpgScriptTool/internal/model/models";
import { cn } from "@/lib/utils";

export function ScanInfo({ root, version }: { root: string; version: number }) {
  const [progress, setProgress] = useState("");
  const [status, setStatus] = useState("");
  const [watching, setWatching] = useState(false);

  useEffect(() => {
    setProgress("");
    setStatus("");
    let live = true;
    const sync = () => {
      ScanService.GetScanStatus()
        .then((s) => {
          if (live && s.scanning) {
            setProgress(`扫描 ${s.scanned}/${s.total || "?"}`);
          }
        })
        .catch(() => {});
      ScanService.IsWatching()
        .then((w) => {
          if (live) setWatching(!!w);
        })
        .catch(() => {});
    };
    sync();

    const offProgress = Events.On("scan:progress", (ev) => {
      const p = ev.data as ScanProgressEvent;
      if (p) setProgress(`扫描 ${p.scanned}/${p.total || "?"}`);
    });
    const offDone = Events.On("scan:done", (ev) => {
      const d = ev.data as ScanDoneEvent;
      setProgress("");
      if (d?.error) {
        setStatus("扫描出错");
      } else {
        setStatus(`已同步 · ${d?.variableCount ?? 0} 变量`);
        window.setTimeout(() => {
          if (live) setStatus("");
        }, 4500);
      }
      sync();
    });

    return () => {
      live = false;
      offProgress();
      offDone();
    };
  }, [root, version]);

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
        progress
          ? "border-primary/40 bg-primary/10 text-primary"
          : watching
            ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-600 dark:text-emerald-400"
            : "border-border bg-[var(--bg-subtle)] text-muted-foreground"
      )}
      title={progress || status || (watching ? "实时监听工程文件变更" : "文件监听已暂停")}
    >
      {progress ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      ) : watching ? (
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
      ) : (
        <Eye className="h-3.5 w-3.5 shrink-0 opacity-60" />
      )}
      <span className="truncate">
        {progress || status || (watching ? "监听中" : "未监听")}
      </span>
      {!progress && !status && watching && (
        <Activity className="ml-auto h-3 w-3 shrink-0 opacity-50" />
      )}
    </div>
  );
}

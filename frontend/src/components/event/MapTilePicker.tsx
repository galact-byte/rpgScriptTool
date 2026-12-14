import { useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { EventService } from "../../../bindings/rpgScriptTool/internal/service";

export type MapLayout = {
  mapId: number;
  mapName: string;
  width: number;
  height: number;
  events: { eventId: number; name: string; x: number; y: number }[];
  freeX: number;
  freeY: number;
  hasFree: boolean;
};

type Props = {
  open: boolean;
  mapId: number | null;
  title?: string;
  /** 当前选中（编辑重定位时） */
  value?: { x: number; y: number } | null;
  /** 允许选中自身占用的格子（编辑时） */
  allowEventId?: number;
  onClose: () => void;
  onPick: (pos: { x: number; y: number }) => void;
};

const CELL = 36;

export function MapTilePicker({
  open,
  mapId,
  title = "选择事件坐标",
  value,
  allowEventId,
  onClose,
  onPick,
}: Props) {
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<{ x: number; y: number } | null>(value || null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open || mapId == null) return;
    setLoading(true);
    setErr("");
    EventService.GetMapLayout(mapId)
      .then((l) => {
        const lay = l as MapLayout;
        setLayout(lay);
        if (value) setSel(value);
        else if (lay.hasFree) setSel({ x: lay.freeX, y: lay.freeY });
        else setSel(null);
      })
      .catch((e) => setErr(String(e)))
      .finally(() => setLoading(false));
  }, [open, mapId]);

  const occ = useMemo(() => {
    const m = new Map<string, { eventId: number; name: string }>();
    for (const e of layout?.events || []) {
      m.set(`${e.x},${e.y}`, { eventId: e.eventId, name: e.name });
    }
    return m;
  }, [layout]);

  const w = layout?.width || 0;
  const h = layout?.height || 0;

  const canConfirm =
    sel != null &&
    (() => {
      const hit = occ.get(`${sel.x},${sel.y}`);
      if (!hit) return true;
      return allowEventId != null && hit.eventId === allowEventId;
    })();

  return (
    <Dialog open={open} onClose={onClose} title={title} wide bodyClassName="!p-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>
            地图 #{mapId}
            {layout?.mapName ? ` · ${layout.mapName}` : ""}
          </span>
          {layout && (
            <span>
              尺寸 {w}×{h}
            </span>
          )}
          <span className="ml-auto tabular-nums">
            选中：
            {sel ? (
              <strong className="text-primary">
                ({sel.x}, {sel.y})
              </strong>
            ) : (
              "—"
            )}
            {hover && (
              <span className="ml-2 text-muted-foreground">
                悬停 ({hover.x},{hover.y})
              </span>
            )}
          </span>
        </div>

        {loading && <p className="text-sm text-muted-foreground">加载地图…</p>}
        {err && <p className="text-sm text-destructive">{err}</p>}

        {layout && !loading && (
          <div className="max-h-[60vh] overflow-auto rounded-xl border border-border bg-muted p-2">
            <div
              className="inline-grid gap-px bg-border"
              style={{
                gridTemplateColumns: `repeat(${w}, ${CELL}px)`,
                gridTemplateRows: `repeat(${h}, ${CELL}px)`,
              }}
            >
              {Array.from({ length: h }).map((_, y) =>
                Array.from({ length: w }).map((_, x) => {
                  const hit = occ.get(`${x},${y}`);
                  const isSelf = hit && allowEventId != null && hit.eventId === allowEventId;
                  const blocked = !!hit && !isSelf;
                  const selected = sel?.x === x && sel?.y === y;
                  return (
                    <button
                      key={`${x}-${y}`}
                      type="button"
                      disabled={blocked}
                      title={
                        hit
                          ? `#${hit.eventId} ${hit.name || "事件"} (${x},${y})`
                          : `(${x}, ${y})`
                      }
                      onMouseEnter={() => setHover({ x, y })}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => {
                        if (blocked) return;
                        setSel({ x, y });
                      }}
                      className={cn(
                        "relative flex items-center justify-center overflow-hidden text-[9px] leading-tight transition",
                        blocked
                          ? "cursor-not-allowed bg-danger-bg text-danger-fg"
                          : "cursor-pointer bg-card hover:bg-accent",
                        selected &&
                          !blocked &&
                          "ring-2 ring-inset ring-primary bg-accent",
                        isSelf && "bg-amber-50 dark:bg-amber-950/50"
                      )}
                      style={{ width: CELL, height: CELL }}
                    >
                      {hit ? (
                        <span className="line-clamp-2 px-0.5 text-center font-medium">
                          {hit.name || `#${hit.eventId}`}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          {x === 0 && y === 0 ? "0,0" : ""}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <i className="inline-block h-3 w-3 rounded-sm bg-card ring-1 ring-border" /> 空闲
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block h-3 w-3 rounded-sm bg-danger-bg ring-1 ring-danger-border" /> 已占用
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="inline-block h-3 w-3 rounded-sm bg-accent ring-2 ring-primary" /> 选中
          </span>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!canConfirm || !sel}
              onClick={() => {
                if (!sel || !canConfirm) return;
                onPick(sel);
                onClose();
              }}
            >
              确认 ({sel ? `${sel.x},${sel.y}` : "—"})
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

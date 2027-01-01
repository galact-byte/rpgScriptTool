import { useCallback, useEffect, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  BaseEdge,
  getBezierPath,
  NodeResizer,
  type Connection,
  type Node,
  type Edge,
  type NodeProps,
  type EdgeProps,
  MarkerType,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import {
  ArrowLeft,
  Plus,
  Save,
  PanelLeft,
  Map as MapIcon,
  FileText,
  Star,
  FolderPlus,
  Trash2,
  Search,
  BoxSelect,
  X,
  GripVertical,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/useTheme";
import { EventEditorDialog } from "@/components/event/EventEditorDialog";
import { MapTilePicker } from "@/components/event/MapTilePicker";
import { useMapMarksStore } from "@/stores/map-marks-store";
import { AppService, EventService } from "../../bindings/rpgScriptTool/internal/service";
import type {
  EventDetail,
  GraphDocument,
  GraphNode,
  GraphEdge,
  GraphGroup,
  NamedID,
  MapEventTile,
} from "../../bindings/rpgScriptTool/internal/model/models";

import { useWorkspaceValue } from '../hooks/useWorkspaceValue';

type Props = { onBack: () => void; projectRoot: string; initialMap?: number; onMapChange?: (id:number) => void };

type EvNodeData = {
  mapId: number;
  eventId: number;
  mapName: string;
  eventName: string;
  variables: string[];
  draft?: boolean;
};

type GroupNodeData = {
  label: string;
  color?: string;
};

type SideEvent = {
  mapId: number;
  mapName: string;
  eventId: number;
  eventName: string;
};

function EventNodeView({ data, selected }: NodeProps) {
  const d = data as EvNodeData;
  return (
    <div
      className={cn(
        "group relative w-[216px] rounded-2xl border bg-card/95 text-card-foreground backdrop-blur-md transition-all",
        selected
          ? "border-primary ring-4 ring-primary/15 shadow-lg"
          : "border-border/90 hover:border-primary/45 shadow-md",
        d.draft && "border-dashed border-amber-400"
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!-left-2 !h-3.5 !w-3.5 !rounded-full !border-2 !border-card !bg-primary !shadow-sm transition-transform hover:!scale-125"
      />
      <div className="overflow-hidden rounded-t-[15px]">
        <div
          className={cn(
            "h-1.5 w-full",
            d.draft
              ? "bg-gradient-to-r from-amber-400 to-orange-400"
              : "bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-400"
          )}
        />
      </div>
      <div className="px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground">
            {d.mapName || `Map ${d.mapId}`}
          </span>
          <span className="font-mono text-[10.5px] font-semibold text-primary">
            #{String(d.eventId).padStart(2, "0")}
          </span>
        </div>
        <div className="mt-1.5 truncate text-sm font-bold text-card-foreground">
          {d.eventName || "未命名事件"}
        </div>
        {d.variables?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {d.variables.slice(0, 6).map((v) => (
              <span
                key={v}
                className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground"
              >
                {v}
              </span>
            ))}
            {d.variables.length > 6 && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                +{d.variables.length - 6}
              </span>
            )}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!-right-2 !h-3.5 !w-3.5 !rounded-full !border-2 !border-card !bg-primary !shadow-sm transition-transform hover:!scale-125"
      />
    </div>
  );
}


const GROUP_COLORS = [
  "rgba(99, 102, 241, 0.10)",
  "rgba(16, 185, 129, 0.10)",
  "rgba(245, 158, 11, 0.12)",
  "rgba(236, 72, 153, 0.10)",
  "rgba(14, 165, 233, 0.10)",
];

function GroupNodeView({ id, data, selected }: NodeProps) {
  const d = data as GroupNodeData;
  const { setNodes } = useReactFlow();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(d.label || "分组");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitle(d.label || "分组");
  }, [d.label]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const next = (title || "").trim() || "分组";
    setEditing(false);
    setTitle(next);
    setNodes((ns) =>
      ns.map((n) =>
        n.id === id
          ? { ...n, data: { ...(n.data as GroupNodeData), label: next } }
          : n
      )
    );
  };

  return (
    <div
      className={cn(
        "relative h-full w-full rounded-2xl border-2 border-dashed shadow-sm",
        selected ? "border-primary/70" : "border-primary/35"
      )}
      style={{
        background: d.color || GROUP_COLORS[0],
        minWidth: 160,
        minHeight: 100,
        // 子节点绝对定位在分组内，需允许溢出绘制手柄
        overflow: "visible",
      }}
    >
      <NodeResizer
        minWidth={160}
        minHeight={100}
        isVisible={selected}
        lineClassName="!border-primary/50"
        handleClassName="!h-2.5 !w-2.5 !rounded-sm !border-primary !bg-card"
      />
      <div className="absolute left-2 right-2 top-2 z-10 flex items-center gap-1">
        {editing ? (
          <input
            ref={inputRef}
            className="h-7 w-full rounded-md border border-primary bg-card px-2 text-xs font-semibold text-foreground outline-none ring-2 ring-ring"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setTitle(d.label || "分组");
                setEditing(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        ) : (
          <button
            type="button"
            className="max-w-full truncate rounded-md bg-card/85 px-2 py-1 text-left text-xs font-semibold text-foreground shadow-sm backdrop-blur hover:bg-card"
            title="双击重命名"
            onDoubleClick={(e) => {
              e.stopPropagation();
              setEditing(true);
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {d.label || "分组"}
          </button>
        )}
      </div>
    </div>
  );
}

function FlowEdge(props: EdgeProps) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd } = props;
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  return (
    <>
      <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} style={{ stroke: "#6366f1", strokeWidth: 2 }} />
      <path
        d={edgePath}
        fill="none"
        stroke="#a5b4fc"
        strokeWidth={2}
        strokeDasharray="6 10"
        className="react-flow__edge-path flow-dash"
        style={{ pointerEvents: "none" }}
      />
    </>
  );
}

const nodeTypes = { event: EventNodeView, group: GroupNodeView };
const edgeTypes = { flow: FlowEdge };

export default function EventManager(props: Props) {
  return (
    <ReactFlowProvider>
      <EventManagerInner {...props} />
    </ReactFlowProvider>
  );
}

function EventManagerInner({ onBack, projectRoot, initialMap, onMapChange }: Props) {
  const toast = useToast();
  const { screenToFlowPosition } = useReactFlow();
  const [maps, setMaps] = useState<NamedID[]>([]);
  const [events, setEvents] = useState<SideEvent[]>([]);
  const [mapId, setMapId] = useState<number | null>(initialMap || null);
  const [directory, setDirectory] = useWorkspaceValue<boolean>(projectRoot,'directory',true);
  const mapIdRef = useRef<number | null>(null);
  const [mapFilter, setMapFilter] = useWorkspaceValue<string>(projectRoot,'canvasMapQuery','');
  const [eventFilter, setEventFilter] = useWorkspaceValue<string>(projectRoot,'canvasEventQuery','');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSnap, setCreateSnap] = useState(true);
  const [createPos, setCreatePos] = useState<{ x: number; y: number } | null>(null);
  const [tilePickOpen, setTilePickOpen] = useState(false);
  const { isDark } = useTheme();
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; flowX: number; flowY: number } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const lastSaveErrorAt = useRef(0);
  const graphReady = useRef(false);
  const graphLoading = useRef(false);
  const nodesRef = useRef<Node[]>([]);
  const edgesRef = useRef<Edge[]>([]);
  const rfWrapper = useRef<HTMLDivElement>(null);
  const [newGroupName, setNewGroupName] = useState("");
  // 默认展示全部地图；勾选后才「仅看本组」，避免空组无法点 ★ 加入
  const [onlyGroupMaps, setOnlyGroupMaps] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchIdx, setSearchIdx] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { setCenter } = useReactFlow();

  /** 节点绝对坐标（考虑 parent 偏移） */
  const absPos = useCallback((n: Node, all: Node[]): { x: number; y: number } => {
    let x = n.position.x;
    let y = n.position.y;
    let pid = n.parentId;
    const guard = new Set<string>();
    while (pid && !guard.has(pid)) {
      guard.add(pid);
      const p = all.find((nn) => nn.id === pid);
      if (!p) break;
      x += p.position.x;
      y += p.position.y;
      pid = p.parentId;
    }
    return { x, y };
  }, []);

  const nodeSize = (n: Node) => {
    const w = Number((n.measured as any)?.width ?? (n.style as any)?.width ?? n.width ?? 200);
    const h = Number((n.measured as any)?.height ?? (n.style as any)?.height ?? n.height ?? 80);
    return { w: Number.isFinite(w) ? w : 200, h: Number.isFinite(h) ? h : 80 };
  };

  /** parents 必须排在 children 前面 */
  const orderParentsFirst = (list: Node[]): Node[] => {
    const parents = list.filter((n) => n.type === "group");
    const children = list.filter((n) => n.type !== "group");
    return [...parents, ...children];
  };

  /** 解绑：去掉 parentId，改回绝对坐标 */
  const detachNode = (n: Node, all: Node[]): Node => {
    if (!n.parentId) {
      const { extent: _e, expandParent: _ep, ...rest } = n as any;
      return { ...rest, parentId: undefined, zIndex: 10 } as Node;
    }
    const abs = absPos(n, all);
    const { parentId: _p, extent: _e, expandParent: _ep, ...rest } = n as any;
    return {
      ...rest,
      parentId: undefined,
      position: { x: abs.x, y: abs.y },
      zIndex: 10,
      draggable: true,
    } as Node;
  };

  const detachChildrenFromGroups = (all: Node[], groupIds: string[]): Node[] => {
    const gset = new Set(groupIds);
    const next = all
      .filter((n) => !gset.has(n.id))
      .map((n) => (n.parentId && gset.has(n.parentId) ? detachNode(n, all) : n));
    return orderParentsFirst(next);
  };

  /**
   * 吸附子节点到分组。
   * 约定：传入的 child 节点当前坐标必须是**画布绝对坐标**（未挂 parent 或已先 detach）。
   */
  const attachChildrenToGroup = (
    all: Node[],
    groupId: string,
    gx: number,
    gy: number,
    childIds: string[]
  ): Node[] => {
    const setIds = new Set(childIds);
    // 先确保目标 children 不挂在其它 parent 上
    const base = all.map((n) => {
      if (setIds.has(n.id) && n.parentId && n.parentId !== groupId) {
        return detachNode(n, all);
      }
      return n;
    });

    const next = base.map((n) => {
      if (n.id === groupId) {
        const w = Number((n.style as any)?.width ?? n.width ?? 280);
        const h = Number((n.style as any)?.height ?? n.height ?? 180);
        return {
          ...n,
          type: "group",
          selected: true,
          connectable: false,
          draggable: true,
          selectable: true,
          zIndex: 0,
          width: w,
          height: h,
          style: { ...(n.style as object), width: w, height: h, zIndex: 0 },
        } as Node;
      }
      if (!setIds.has(n.id) || n.type === "group") {
        return { ...n, selected: false } as Node;
      }
      // n.position 此时应为绝对坐标
      const abs = n.parentId ? absPos(n, base) : n.position;
      return {
        ...n,
        parentId: groupId,
        // 不用 extent:parent，允许拖出后由 onNodeDragStop 脱离
        extent: undefined,
        expandParent: false,
        position: { x: abs.x - gx, y: abs.y - gy },
        zIndex: 10,
        selected: false,
        draggable: true,
        connectable: true,
      } as Node;
    });
    return orderParentsFirst(next);
  };

  /** 判断点是否在分组框内（含边距） */
  const pointInGroup = (px: number, py: number, g: Node, margin = 8) => {
    const w = Number((g.style as any)?.width ?? g.width ?? 280);
    const h = Number((g.style as any)?.height ?? g.height ?? 180);
    return (
      px >= g.position.x - margin &&
      py >= g.position.y - margin &&
      px <= g.position.x + w + margin &&
      py <= g.position.y + h + margin
    );
  };

  const createGroupFromSelection = useCallback(() => {
    const selected = nodes.filter((n) => n.selected && n.type !== "group");
    const bases = selected.length ? selected : nodes.filter((n) => n.type !== "group");
    if (!bases.length) {
      toast.push("画布上没有可分组的事件节点", "info");
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of bases) {
      const abs = absPos(n, nodes);
      const { w, h } = nodeSize(n);
      minX = Math.min(minX, abs.x);
      minY = Math.min(minY, abs.y);
      maxX = Math.max(maxX, abs.x + w);
      maxY = Math.max(maxY, abs.y + h);
    }
    const pad = 36;
    const x = minX - pad;
    const y = minY - pad - 12;
    const width = Math.max(200, maxX - minX + pad * 2);
    const height = Math.max(140, maxY - minY + pad * 2 + 12);
    const count = nodes.filter((n) => n.type === "group").length;
    const id = `group_${Date.now()}`;
    const label = `分组 ${count + 1}`;
    const childIds = bases.map((n) => n.id);
    setNodes((ns) => {
      // 目标子节点全部先解绑为绝对坐标，避免重复相对化
      const withAbs = ns.map((n) => (childIds.includes(n.id) ? detachNode(n, ns) : n));
      const withGroup: Node[] = [
        {
          id,
          type: "group",
          position: { x, y },
          width,
          height,
          style: { width, height, zIndex: 0 },
          zIndex: 0,
          selected: true,
          data: {
            label,
            color: GROUP_COLORS[count % GROUP_COLORS.length],
          } as GroupNodeData,
          connectable: false,
          draggable: true,
        },
        ...withAbs.filter((n) => n.id !== id),
      ];
      return attachChildrenToGroup(withGroup, id, x, y, childIds);
    });
    toast.push(
      selected.length
        ? `已创建分组框并吸附 ${selected.length} 个事件`
        : `已创建分组框并吸附 ${bases.length} 个事件`,
      "ok"
    );
  }, [nodes, setNodes, toast, absPos, attachChildrenToGroup, detachNode]);

  const removeCanvasNodes = useCallback(
    (ids: string[]) => {
      const idsToRemove = new Set(ids);
      const groupIDs = nodesRef.current
        .filter((n) => idsToRemove.has(n.id) && n.type === "group")
        .map((n) => n.id);
      const childIDsToKeep = new Set(
        nodesRef.current
          .filter((n) => n.parentId && groupIDs.includes(n.parentId))
          .map((n) => n.id)
      );
      const eventIDs = new Set(
        nodesRef.current
          .filter((n) => idsToRemove.has(n.id) && n.type !== "group" && !childIDsToKeep.has(n.id))
          .map((n) => n.id)
      );
      if (!groupIDs.length && !eventIDs.size) return;

      setNodes((ns) => {
        const withoutGroups = detachChildrenFromGroups(ns, groupIDs);
        const next = withoutGroups.filter((n) => !eventIDs.has(n.id));
        nodesRef.current = next;
        return next;
      });
      if (eventIDs.size) {
        setEdges((es) => es.filter((e) => !eventIDs.has(e.source) && !eventIDs.has(e.target)));
      }
    },
    [setNodes, setEdges, detachChildrenFromGroups]
  );

  const deleteSelectedGroups = useCallback(() => {
    const ids = nodes.filter((n) => n.selected && n.type === "group").map((n) => n.id);
    if (!ids.length) {
      toast.push("请先选中分组框", "info");
      return;
    }
    removeCanvasNodes(ids);
    toast.push(`已删除 ${ids.length} 个分组框（子事件已保留）`, "ok");
  }, [nodes, removeCanvasNodes, toast]);

  const searchHits = (() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return [] as { id: string; kind: "event" | "group"; label: string; x: number; y: number }[];
    const hits: { id: string; kind: "event" | "group"; label: string; x: number; y: number }[] = [];
    for (const n of nodes) {
      if (n.type === "group") {
        const d = n.data as GroupNodeData;
        const label = d.label || "分组";
        if (label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)) {
          const w = Number((n.style as any)?.width ?? 200);
          const h = Number((n.style as any)?.height ?? 140);
          hits.push({
            id: n.id,
            kind: "group",
            label,
            x: n.position.x + w / 2,
            y: n.position.y + h / 2,
          });
        }
      } else {
        const d = n.data as EvNodeData;
        const label = `#${d.eventId} ${d.eventName || "未命名"}`;
        const hay = `${label} ${d.mapName || ""}`.toLowerCase();
        if (hay.includes(q) || String(d.eventId).includes(q)) {
          const abs = absPos(n, nodes);
          hits.push({
            id: n.id,
            kind: "event",
            label,
            x: abs.x + 100,
            y: abs.y + 40,
          });
        }
      }
    }
    return hits;
  })();

  const focusHit = useCallback(
    (idx: number) => {
      if (!searchHits.length) return;
      const i = ((idx % searchHits.length) + searchHits.length) % searchHits.length;
      setSearchIdx(i);
      const hit = searchHits[i];
      setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === hit.id })));
      setCenter(hit.x, hit.y, { zoom: 1.1, duration: 350 });
    },
    [searchHits, setCenter, setNodes]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isF = e.key === "f" || e.key === "F";
      if ((e.ctrlKey || e.metaKey) && isF) {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 30);
      }
      if (e.key === "Escape" && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen]);


  const groups = useMapMarksStore((s) => s.groups);
  const activeGroupId = useMapMarksStore((s) => s.activeGroupId);
  const addGroup = useMapMarksStore((s) => s.addGroup);
  const removeGroup = useMapMarksStore((s) => s.removeGroup);
  const setActiveGroup = useMapMarksStore((s) => s.setActiveGroup);
  const toggleMapInGroup = useMapMarksStore((s) => s.toggleMapInGroup);
  const setMarksProjectRoot = useMapMarksStore((s) => s.setProjectRoot);

  const activeGroup = groups.find((g) => g.id === activeGroupId) || null;

  // 收藏分组按 RPG 项目根目录隔离，避免不同项目同地图 ID 串用。
  useEffect(() => {
    let active = true;
    AppService.GetDashboard()
      .then((dashboard) => {
        if (active) setMarksProjectRoot(dashboard.projectPath || "");
      })
      .catch(() => {
        if (active) setMarksProjectRoot("");
      });
    return () => {
      active = false;
    };
  }, [setMarksProjectRoot]);

  const loadMaps = useCallback(async () => {
    try {
      const list = (await EventService.ListAllMaps()) as NamedID[] | null;
      setMaps((list || []).filter((m) => m && m.id > 0));
    } catch (e) {
      toast.push(String(e), "err");
    }
  }, [toast]);

  const loadEvents = useCallback(
    async (id: number) => {
      try {
        const list = (await EventService.ListMapEvents(id)) as MapEventTile[] | null;
        // 地图 A 的慢响应不能覆盖用户后来选中的地图 B。
        if (mapIdRef.current !== id) return;
        const mapName = maps.find((m) => m.id === id)?.name || "";
        setEvents(
          ((list as MapEventTile[]) || []).map((e) => ({
            mapId: id,
            mapName,
            eventId: e.eventId,
            eventName: e.name || "",
          }))
        );
      } catch (e) {
        if (mapIdRef.current === id) toast.push(String(e), "err");
      }
    },
    [toast, maps]
  );

  const loadGraph = useCallback(async () => {
    try {
      const doc = (await EventService.LoadGraph("main")) as GraphDocument;
      const groupNodes: Node[] = ((doc as any).groups || []).map((g: GraphGroup, i: number) => {
        const w = Math.max(160, g.width || 280);
        const h = Math.max(100, g.height || 180);
        return {
          id: g.id || `group_${i}`,
          type: "group",
          position: { x: g.x || 0, y: g.y || 0 },
          width: w,
          height: h,
          style: { width: w, height: h, zIndex: 0 },
          zIndex: 0,
          data: {
            label: g.label || "分组",
            color: g.color || GROUP_COLORS[i % GROUP_COLORS.length],
          } as GroupNodeData,
          draggable: true,
          selectable: true,
          connectable: false,
        };
      });
      const eventNodes: Node[] = (doc.nodes || []).map((n: GraphNode) => ({
        id: n.id,
        type: "event",
        position: { x: n.x || 0, y: n.y || 0 },
        zIndex: 10,
        style: { width: 200, zIndex: 10 },
        data: {
          mapId: n.mapId,
          eventId: n.eventId,
          mapName: n.mapName,
          eventName: n.eventName || n.label,
          variables: [],
          draft: n.draft,
        } as EvNodeData,
      }));
      // hydrate variables
      for (const n of eventNodes) {
        const d = n.data as EvNodeData;
        try {
          const det = (await EventService.GetEventDetail(d.mapId, d.eventId)) as EventDetail;
          d.variables = (det.variables as string[]) || [];
          d.eventName = det.name || d.eventName;
          d.mapName = det.mapName || d.mapName;
        } catch {
          /* node may be draft missing */
        }
      }
      const es: Edge[] = (doc.edges || []).map((e: GraphEdge) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: "flow",
        markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
      }));
      // 磁盘上的 x/y 一律是绝对坐标。先铺平，再按 parentId/childIds 吸附一次。
      let merged: Node[] = orderParentsFirst([...groupNodes, ...eventNodes]);
      const groupsMeta: GraphGroup[] = ((doc as any).groups || []) as GraphGroup[];
      const parentMap = new Map<string, string>();
      for (const raw of doc.nodes || []) {
        if (raw.parentId) parentMap.set(raw.id, raw.parentId);
      }
      for (const g of groupsMeta) {
        for (const cid of g.childIds || []) {
          if (cid) parentMap.set(cid, g.id);
        }
      }
      // 校验 parent 必须存在且为 group，否则忽略（避免幽灵 parent 导致节点消失）
      const groupIdSet = new Set(groupNodes.map((g) => g.id));
      const byParent: Record<string, string[]> = {};
      parentMap.forEach((gid, cid) => {
        if (!groupIdSet.has(gid)) return;
        if (!eventNodes.some((e) => e.id === cid)) return;
        (byParent[gid] ||= []).push(cid);
      });
      for (const [gid, children] of Object.entries(byParent)) {
        const g = merged.find((n) => n.id === gid);
        if (!g) continue;
        merged = attachChildrenToGroup(merged, gid, g.position.x, g.position.y, children);
      }
      setNodes(orderParentsFirst(merged));
      setEdges(es);
    } catch (e) {
      console.error(e);
      // 兜底：至少显示事件节点，避免整页空白
      try {
        const doc = (await EventService.LoadGraph("main")) as GraphDocument;
        const fallback = (doc.nodes || []).map((n: GraphNode) => ({
          id: n.id,
          type: "event" as const,
          position: { x: n.x || 0, y: n.y || 0 },
          zIndex: 10,
          style: { width: 200, zIndex: 10 },
          data: {
            mapId: n.mapId,
            eventId: n.eventId,
            mapName: n.mapName,
            eventName: n.eventName || n.label,
            variables: [],
            draft: n.draft,
          } as EvNodeData,
        }));
        setNodes(fallback);
      } catch {
        /* ignore */
      }
    }
  }, [setNodes, setEdges]); // attach* 为稳定纯函数逻辑，勿放入 deps 以免反复 load 清空画布

  // 地图列表可随 toast 等变化刷新；画布只加载一次，避免覆盖用户刚拖入的节点
  useEffect(() => {
    loadMaps();
  }, [loadMaps]);

  useEffect(() => {
    if (graphReady.current || graphLoading.current) return;
    graphLoading.current = true;
    (async () => {
      try {
        await loadGraph();
      } finally {
        graphLoading.current = false;
        graphReady.current = true;
      }
    })();
    // 故意只在挂载时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mapIdRef.current = mapId;
    if (mapId != null) loadEvents(mapId);
  }, [mapId, loadEvents]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const persistGraph = useCallback(
    (ns: Node[], es: Edge[], immediate = false) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const enqueue = () => {
        const eventNodes = ns.filter((n) => n.type !== "group");
        const groupNodes = ns.filter((n) => n.type === "group");
        const doc: GraphDocument = {
          tabId: "main",
          title: "画布1",
          nodes: eventNodes.map((n) => {
            const d = n.data as EvNodeData;
            const abs = absPos(n, ns);
            return {
              id: n.id,
              mapId: d.mapId,
              eventId: d.eventId,
              mapName: d.mapName,
              eventName: d.eventName,
              x: abs.x,
              y: abs.y,
              draft: !!d.draft,
              label: d.eventName,
              parentId: n.parentId || "",
            };
          }),
          edges: es.map((e) => ({ id: e.id, source: e.source, target: e.target })),
          groups: groupNodes.map((n) => {
            const d = n.data as GroupNodeData;
            const w = Number((n.style as any)?.width ?? n.width ?? 280);
            const h = Number((n.style as any)?.height ?? n.height ?? 180);
            return {
              id: n.id,
              label: d.label || "分组",
              x: n.position.x,
              y: n.position.y,
              width: w,
              height: h,
              color: d.color || "",
              childIds: eventNodes.filter((c) => c.parentId === n.id).map((c) => c.id),
            };
          }),
        };
        // 每个版本按入队顺序执行，后续快照绝不会被较早 RPC 的迟到响应覆盖。
        const save = async () => {
          try {
            await EventService.SaveGraph(doc);
          } catch (err) {
            console.error(err);
            const now = Date.now();
            if (now - lastSaveErrorAt.current >= 5000) {
              lastSaveErrorAt.current = now;
              toast.push("画布保存失败，请检查项目后重试", "err");
            }
          }
        };
        saveQueue.current = saveQueue.current.then(save, save);
      };
      if (immediate) enqueue();
      else saveTimer.current = setTimeout(enqueue, 400);
    },
    [absPos, toast]
  );

  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
    if (!graphReady.current || graphLoading.current) return;
    persistGraph(nodes, edges);
  }, [nodes, edges, persistGraph]);

  const onConnect = useCallback(
    (c: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...c,
            type: "flow",
            markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
          },
          eds
        )
      );
    },
    [setEdges]
  );

  const addEventToCanvas = async (
    ev: { mapId: number; mapName: string; eventId: number; eventName: string; variables?: string[] },
    pos?: { x: number; y: number }
  ) => {
    const id = `m${ev.mapId}_e${ev.eventId}`;
    if (nodes.some((n) => n.id === id)) {
      toast.push("画布上已有该事件", "info");
      return;
    }
    const position = pos || { x: 120 + nodes.length * 40, y: 80 + nodes.length * 30 };
    setNodes((ns) => {
      const next = orderParentsFirst([
        ...ns,
        {
          id,
          type: "event",
          position,
          zIndex: 10,
          // 固定尺寸，避免作为 group 子节点时被拉成 100% 宽
          style: { width: 200, zIndex: 10 },
          data: {
            mapId: ev.mapId,
            eventId: ev.eventId,
            mapName: ev.mapName,
            eventName: ev.eventName,
            variables: ev.variables || [],
          } as EvNodeData,
        },
      ]);
      nodesRef.current = next;
      if (graphReady.current) {
        persistGraph(next, edgesRef.current);
      }
      return next;
    });
    toast.push(`已加入画布：#${ev.eventId} ${ev.eventName || ""}`, "ok");
  };

  const openDetail = async (mapId: number, eventId: number) => {
    try {
      const d = (await EventService.GetEventDetail(mapId, eventId)) as EventDetail;
      setDetail(d);
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  // 单击仅选中（xyflow 默认行为）；双击才打开事件详情
  const onNodeDoubleClick = (_: any, node: Node) => {
    if (node.type === "group") return;
    const d = node.data as EvNodeData;
    if (d.draft) return;
    openDetail(d.mapId, d.eventId);
  };

  // 删除选中的事件节点（连带其相关连线）；节点状态变更后由持久化 effect 自动存库
  const deleteSelectedNodes = useCallback(() => {
    const ids = nodes.filter((n) => n.selected && n.type !== "group").map((n) => n.id);
    if (!ids.length) {
      toast.push("请先选中要删除的事件节点", "info");
      return;
    }
    removeCanvasNodes(ids);
    toast.push(`已删除 ${ids.length} 个事件节点`, "ok");
  }, [nodes, removeCanvasNodes, toast]);

  const onBeforeDelete = useCallback(
    async ({ nodes: deletingNodes, edges: deletingEdges }: { nodes: Node[]; edges: Edge[] }) => {
      const groupIDs = deletingNodes.filter((n) => n.type === "group").map((n) => n.id);
      if (!groupIDs.length) return true;
      // 键盘删除分组与工具栏走同一路径；子节点改为绝对坐标后保留。
      removeCanvasNodes(deletingNodes.map((n) => n.id));
      const edgeIDs = new Set(deletingEdges.map((e) => e.id));
      if (edgeIDs.size) setEdges((es) => es.filter((e) => !edgeIDs.has(e.id)));
      return false;
    },
    [removeCanvasNodes, setEdges]
  );

  /** 子节点拖出分组框外 → 自动脱离 */
  const onNodeDragStop = useCallback(
    (_: any, node: Node) => {
      if (node.type === "group" || !node.parentId) return;
      setNodes((ns) => {
        const parent = ns.find((n) => n.id === node.parentId && n.type === "group");
        const cur = ns.find((n) => n.id === node.id) || node;
        if (!parent) {
          return orderParentsFirst(ns.map((n) => (n.id === node.id ? detachNode(n, ns) : n)));
        }
        const abs = absPos(cur, ns);
        const { w, h } = nodeSize(cur);
        const cx = abs.x + w / 2;
        const cy = abs.y + h / 2;
        if (pointInGroup(cx, cy, parent, 4)) return ns;
        const label = (parent.data as GroupNodeData)?.label || "分组";
        toast.push(`已移出分组「${label}」`, "info");
        return orderParentsFirst(ns.map((n) => (n.id === node.id ? detachNode(n, ns) : n)));
      });
    },
    [setNodes, absPos, toast]
  );

  const selectMap = useCallback((id: number) => {
    // 在发出下一次请求前同步更新，避免旧地图响应倒灌到新选择。
    mapIdRef.current = id;
    setMapId(id);
    onMapChange?.(id);
    setEvents([]);
  }, [onMapChange]);

  const onDragStart = (e: React.DragEvent, ev: SideEvent) => {
    e.dataTransfer.setData("application/rm-event", JSON.stringify(ev));
    e.dataTransfer.effectAllowed = "copy";
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("application/rm-event");
    if (!raw) return;
    const ev = JSON.parse(raw) as SideEvent;
    const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addEventToCanvas(ev, { x: pos.x - 90, y: pos.y - 24 });
  };

  const createEvent = async () => {
    if (mapId == null) {
      toast.push("请先在左侧选择地图", "err");
      return;
    }
    try {
      const res: any = await EventService.CreateMapEvent({
        mapId,
        name: createName || "",
        x: createPos?.x ?? 0,
        y: createPos?.y ?? 0,
        autoPlace: !createPos,
        snapshot: createSnap,
      });
      toast.push(`已创建事件 #${res.eventId} ${res.name}${res.snapshotId ? ` · 快照#${res.snapshotId}` : ""}`);
      setCreateOpen(false);
      setCreateName("");
      await loadEvents(mapId);
      // 放入画布
      addEventToCanvas(
        {
          mapId,
          mapName: maps.find((m) => m.id === mapId)?.name || "",
          eventId: res.eventId,
          eventName: res.name,
        },
        ctxMenu ? { x: ctxMenu.flowX, y: ctxMenu.flowY } : undefined
      );
      setCtxMenu(null);
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  // 注意：不要默认「仅显示组内地图」——空分组时会变成空列表，导致无法点 ★ 加入。
  // 选中分组时仍展示全部地图，组内地图置顶；可选「仅看本组」。
  const filteredMaps = maps
    .filter((m) => {
      if (onlyGroupMaps && activeGroup && !activeGroup.mapIds.includes(Number(m.id))) {
        return false;
      }
      const s = mapFilter.trim().toLowerCase();
      if (!s) return true;
      return String(m.id).includes(s) || (m.name || "").toLowerCase().includes(s);
    })
    .slice()
    .sort((a, b) => {
      if (!activeGroup) return a.id - b.id;
      const ai = activeGroup.mapIds.includes(Number(a.id)) ? 0 : 1;
      const bi = activeGroup.mapIds.includes(Number(b.id)) ? 0 : 1;
      if (ai !== bi) return ai - bi;
      return a.id - b.id;
    });

  const filteredEvents = events.filter((ev) => {
    const s = eventFilter.trim().toLowerCase();
    if (!s) return true;
    return String(ev.eventId).includes(s) || (ev.eventName || "").toLowerCase().includes(s);
  });

  return (
    <div className="event-canvas flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-border bg-card/90 px-4 py-2.5 backdrop-blur-md sm:gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> 返回事件
        </Button>
        <Button variant="ghost" size="sm" aria-expanded={directory} onClick={() => setDirectory(v => !v)}>
          <PanelLeft size={16}/> 地图目录
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={createGroupFromSelection}
            title="根据选中事件创建分组框（未选中则框住全部事件）"
          >
            <BoxSelect className="h-4 w-4" /> 分组框
          </Button>
          <Button size="sm" variant="outline" onClick={deleteSelectedGroups} title="删除选中的分组框">
            <Trash2 className="h-4 w-4" /> 删分组
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setSearchOpen(true);
              setTimeout(() => searchInputRef.current?.focus(), 30);
            }}
            title="搜索画布 (Ctrl+F)"
          >
            <Search className="h-4 w-4" /> 搜索
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setCreatePos(null);
              setCreateOpen(true);
            }}
            disabled={mapId == null}
          >
            <Plus className="h-4 w-4" /> 创建空事件
          </Button>
          <Button size="sm" onClick={() => persistGraph(nodes, edges, true)}>
            <Save className="h-4 w-4" /> 保存画布
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <aside
          hidden={!directory}
          className="canvas-directory flex shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-card/95 backdrop-blur-md"
          style={{ boxShadow: "var(--shadow-card)" }}
        >
          {/* 标记地图分组 */}
          <div className="border-b border-border/70 bg-muted/35 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Star className="h-3.5 w-3.5 text-amber-500" />
                收藏分组
              </span>
              {activeGroup && (
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground border border-border">
                  <input
                    type="checkbox"
                    className="h-3 w-3 accent-primary"
                    checked={onlyGroupMaps}
                    onChange={(e) => setOnlyGroupMaps(e.target.checked)}
                  />
                  仅看本组
                </label>
              )}
            </div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveGroup(null)}
                className={cn(
                  "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all",
                  !activeGroupId
                    ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm"
                    : "bg-card text-muted-foreground border border-border hover:border-primary/40 hover:text-foreground"
                )}
              >
                全部地图
              </button>
              {groups.map((g) => (
                <span key={g.id} className="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveGroup(g.id)}
                    className={cn(
                      "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all",
                      activeGroupId === g.id
                        ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm"
                        : "bg-card text-muted-foreground border border-border hover:border-primary/40 hover:text-foreground"
                    )}
                  >
                    {g.name}
                    <span className="ml-1 font-mono opacity-75">{g.mapIds.length}</span>
                  </button>
                  <button
                    type="button"
                    className="cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:bg-danger-bg hover:text-destructive"
                    title="删除分组"
                    onClick={() => {
                      if (confirm(`删除分组「${g.name}」？`)) removeGroup(g.id);
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <Input
                className="h-8 bg-card text-xs"
                placeholder="新建地图分组…"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newGroupName.trim()) {
                    addGroup(newGroupName.trim());
                    setNewGroupName("");
                  }
                }}
              />
              <Button
                size="sm"
                variant="secondary"
                className="h-8 shrink-0 px-2.5"
                title="添加分组"
                onClick={() => {
                  if (!newGroupName.trim()) return;
                  addGroup(newGroupName.trim());
                  setNewGroupName("");
                }}
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* 地图列表 */}
          <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <MapIcon className="h-3.5 w-3.5 text-primary" />
              地图列表
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10.5px] font-semibold text-muted-foreground">
              {filteredMaps.length}/{maps.length}
            </span>
          </div>
          <div className="px-2.5 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 pl-8 text-xs bg-muted/50 border-transparent focus:bg-card"
                placeholder="搜索地图名称或 ID…"
                value={mapFilter}
                onChange={(e) => setMapFilter(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-[34%] space-y-1 overflow-y-auto px-2 pb-2">
            {filteredMaps.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {maps.length === 0
                  ? "请先打开并扫描项目"
                  : onlyGroupMaps && activeGroup
                    ? `「${activeGroup.name}」还没有地图，取消「仅看本组」后点 ★ 加入`
                    : "无匹配地图"}
              </p>
            ) : (
              filteredMaps.map((m) => {
                const mid = Number(m.id);
                const inActive = !!activeGroup?.mapIds.includes(mid);
                const selectedMap = mapId === mid;
                return (
                  <div
                    key={m.id}
                    className={cn(
                      "group flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-[13px] transition-all",
                      selectedMap
                        ? "border-primary/35 bg-gradient-to-r from-indigo-500/12 via-violet-500/8 to-transparent text-foreground shadow-xs"
                        : inActive
                          ? "border-amber-400/30 bg-amber-50/50 hover:border-amber-400/50 dark:bg-amber-950/20"
                          : "border-transparent hover:bg-muted/80"
                    )}
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                      onClick={() => selectMap(mid)}
                    >
                      <span
                        className={cn(
                          "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-bold transition-colors",
                          selectedMap
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground group-hover:bg-card"
                        )}
                      >
                        {String(mid).padStart(3, "0")}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate font-medium",
                          selectedMap ? "font-semibold text-primary" : "text-foreground"
                        )}
                      >
                        {m.name || "未命名地图"}
                      </span>
                    </button>
                    {activeGroup ? (
                      <button
                        type="button"
                        title={inActive ? `从「${activeGroup.name}」移除` : `加入「${activeGroup.name}」`}
                        className={cn(
                          "shrink-0 cursor-pointer rounded-lg p-1 transition-colors",
                          inActive
                            ? "text-amber-500 hover:bg-amber-500/15"
                            : "text-muted-foreground/50 opacity-0 group-hover:opacity-100 hover:text-amber-500"
                        )}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const wasIn = activeGroup.mapIds.includes(mid);
                          toggleMapInGroup(activeGroup.id, mid);
                          toast.push(
                            wasIn
                              ? `已从「${activeGroup.name}」移除 #${mid}`
                              : `已加入「${activeGroup.name}」：#${mid}`,
                            "ok"
                          );
                        }}
                      >
                        <Star className={cn("h-3.5 w-3.5", inActive && "fill-current")} />
                      </button>
                    ) : groups.length > 0 ? (
                      <button
                        type="button"
                        title="先选择一个分组"
                        className="shrink-0 cursor-pointer rounded-lg p-1 text-muted-foreground/35 opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          toast.push("请先点选上方的分组，再点 ★ 收藏地图", "info");
                        }}
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          {/* 事件列表 */}
          <div className="flex items-center justify-between border-t border-border/70 px-3 pt-3 pb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <FileText className="h-3.5 w-3.5 text-violet-500" />
              事件卡片 {mapId != null ? `· Map ${mapId}` : ""}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10.5px] font-semibold text-muted-foreground">
              {filteredEvents.length}
            </span>
          </div>
          <div className="px-2.5 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 pl-8 text-xs bg-muted/50 border-transparent focus:bg-card"
                placeholder="搜索事件或拖入画布…"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                disabled={mapId == null}
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-3">
            {mapId == null ? (
              <p className="py-8 text-center text-xs text-muted-foreground">请先在上方选择地图</p>
            ) : filteredEvents.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">该地图暂无事件</p>
            ) : (
              filteredEvents.map((ev) => (
                <div
                  key={ev.eventId}
                  draggable
                  onDragStart={(e) => onDragStart(e, ev)}
                  className="group flex items-center gap-1.5 rounded-xl border border-border/70 bg-background/60 px-2 py-1.5 transition-all hover:border-primary/40 hover:bg-card hover:shadow-sm active:scale-[0.99] active:cursor-grabbing"
                >
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 group-hover:text-muted-foreground" />
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-0.5 text-left"
                    title="点击编辑事件，或拖拽到右侧画布"
                    onClick={() => openDetail(ev.mapId, ev.eventId)}
                  >
                    <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-muted-foreground">
                      #{String(ev.eventId).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-card-foreground group-hover:text-primary">
                      {ev.eventName || "未命名事件"}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-muted/80 text-muted-foreground transition-all hover:bg-gradient-to-r hover:from-indigo-500 hover:to-violet-500 hover:text-white hover:shadow-sm"
                    title="加入画布"
                    aria-label={`加入画布：${ev.eventName || ev.eventId}`}
                    onClick={() => addEventToCanvas(ev)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        <div
          className="relative min-w-0 flex-1 overflow-hidden rounded-2xl border border-border bg-background"
          style={{ boxShadow: "var(--shadow-card)" }}
          ref={rfWrapper}
          onDrop={onDrop}
          onDragOver={(e) => e.preventDefault()}
          onContextMenu={(e) => {
            e.preventDefault();
            const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
            setCtxMenu({
              x: e.clientX,
              y: e.clientY,
              flowX: pos.x,
              flowY: pos.y,
            });
          }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeDoubleClick={onNodeDoubleClick}
            onNodeDragStop={onNodeDragStop}
            onBeforeDelete={onBeforeDelete}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ maxZoom: 1.1 }}
            // 交互约定：
            // - 左键拖节点；空白处左键平移画布
            // - Shift+点击 / Shift+框选 多选
            // - 拖分组框 → 子事件跟随；子事件拖出框外 → 自动脱离
            multiSelectionKeyCode="Shift"
            selectionKeyCode="Shift"
            // 左键：拖节点；空白处拖动画布；Shift+拖：框选
            panOnDrag
            panOnScroll
            selectNodesOnDrag={false}
            elementsSelectable
            nodesDraggable
            nodesConnectable
            connectionRadius={32}
            elevateNodesOnSelect
            deleteKeyCode={["Backspace", "Delete"]}
            colorMode={isDark ? "dark" : "light"}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={16} size={1} color="var(--canvas-dot)" />
            <Controls />
            {nodes.length > 0 && <MiniMap pannable zoomable className="!bg-card !border-border" />}
            {!nodes.length && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
                <div className="flex max-w-sm flex-col items-center rounded-2xl border border-border/80 bg-card/80 px-8 py-7 text-center backdrop-blur-md" style={{ boxShadow: "var(--shadow-card)" }}>
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/15 via-violet-500/15 to-sky-500/15 text-primary">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-bold text-foreground">编排你的事件关系画布</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {directory
                      ? "从左侧拖拽事件卡片到此处，或点击卡片右侧的 + 一键加入；右键空白处可快速新建事件或分组框。"
                      : "点击左上角「地图目录」展开侧边栏，即可拖入或添加事件节点。"}
                  </p>
                </div>
              </div>
            )}
          </ReactFlow>

          {searchOpen && (
            <div className="absolute left-1/2 top-3 z-40 w-[min(420px,92%)] -translate-x-1/2 rounded-xl border border-border bg-card/95 p-3 shadow-xl backdrop-blur">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-muted-foreground">画布搜索 · Ctrl+F</div>
                <button
                  type="button"
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => setSearchOpen(false)}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  className="h-8 w-full rounded-lg border border-input bg-card pl-8 pr-3 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                  placeholder="搜索事件名 / 分组名 / 事件ID…"
                  value={searchQ}
                  onChange={(e) => {
                    setSearchQ(e.target.value);
                    setSearchIdx(-1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (!searchHits.length) return;
                      if (e.shiftKey) focusHit(searchIdx < 0 ? searchHits.length - 1 : searchIdx - 1);
                      else focusHit(searchIdx + 1);
                    }
                    if (e.key === "Escape") setSearchOpen(false);
                  }}
                />
              </div>
              <div className="mt-2 max-h-48 overflow-auto rounded-lg border border-border">
                {!searchQ.trim() ? (
                  <p className="p-3 text-center text-[11px] text-muted-foreground">输入关键字开始搜索</p>
                ) : !searchHits.length ? (
                  <p className="p-3 text-center text-[11px] text-muted-foreground">无匹配结果</p>
                ) : (
                  searchHits.map((h, i) => (
                    <button
                      key={h.id}
                      type="button"
                      className={
                        "flex w-full items-center gap-2 border-b border-border/60 px-3 py-1.5 text-left text-xs hover:bg-muted " +
                        (i === searchIdx ? "bg-accent text-accent-foreground" : "")
                      }
                      onClick={() => focusHit(i)}
                    >
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {h.kind === "group" ? "分组" : "事件"}
                      </span>
                      <span className="truncate font-medium">{h.label}</span>
                    </button>
                  ))
                )}
              </div>
              {searchHits.length > 0 && (
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  Enter 下一项 · Shift+Enter 上一项 · {searchIdx + 1}/{searchHits.length}
                </p>
              )}
            </div>
          )}

          {ctxMenu && (
            <div
              className="fixed z-50 min-w-[160px] overflow-hidden rounded-xl border border-border bg-card py-1 text-foreground shadow-xl"
              style={{ left: ctxMenu.x, top: ctxMenu.y }}
            >
              {nodes.some((n) => n.selected && n.type !== "group") && (
                <button
                  className="block w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-muted dark:text-red-400"
                  onClick={() => {
                    deleteSelectedNodes();
                    setCtxMenu(null);
                  }}
                >
                  删除选中节点
                </button>
              )}
              <button
                className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  setCreatePos(null);
                  setCreateOpen(true);
                }}
              >
                创建空事件…
              </button>
              <button
                className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  if (!ctxMenu) return;
                  const count = nodes.filter((n) => n.type === "group").length;
                  const id = `group_${Date.now()}`;
                  setNodes((ns) => [
                    {
                      id,
                      type: "group",
                      position: { x: ctxMenu.flowX - 120, y: ctxMenu.flowY - 60 },
                      width: 280,
                      height: 180,
                      style: { width: 280, height: 180, zIndex: 0 },
                      zIndex: 0,
                      selected: true,
                      data: {
                        label: `分组 ${count + 1}`,
                        color: GROUP_COLORS[count % GROUP_COLORS.length],
                      } as GroupNodeData,
                      connectable: false,
                    },
                    ...ns.map((n) => ({ ...n, selected: false })),
                  ]);
                  setCtxMenu(null);
                  toast.push("已在此处创建分组框", "ok");
                }}
              >
                在此新建分组框
              </button>
              <button
                className="block w-full px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
                onClick={() => setCtxMenu(null)}
              >
                取消
              </button>
            </div>
          )}
          {ctxMenu && <div className="fixed inset-0 z-40" onClick={() => setCtxMenu(null)} />}
        </div>
      </div>

      <EventEditorDialog
        projectRoot={projectRoot}
        open={!!detail}
        detail={detail}
        onClose={() => setDetail(null)}
        onSaved={async () => {
          if (mapId != null) await loadEvents(mapId);
          await loadMaps();
          // 不 loadGraph：会整表覆盖画布，冲掉本地节点
        }}
      />

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="创建空事件">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            将在地图 #{mapId ?? "?"} 追加 max(id)+1 的新事件。坐标默认从 (0,0) 扫描第一个空闲格；也可在格子画布中手动点选（已有事件的格子不可选）。
          </p>
          <label className="block space-y-1 text-sm">
            事件名称
            <Input value={createName} onChange={(e) => setCreateName(e.target.value)} placeholder="自动 EV###" />
          </label>
          <div className="rounded-xl border border-border bg-muted p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-muted-foreground">事件坐标</div>
                <div className="mt-0.5 font-medium tabular-nums text-card-foreground">
                  {createPos ? `(${createPos.x}, ${createPos.y})` : "自动：首个空闲格（从 0,0）"}
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setTilePickOpen(true)} disabled={mapId == null}>
                格子画布选点
              </Button>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={createSnap} onChange={(e) => setCreateSnap(e.target.checked)} />
            写入前创建快照
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button onClick={createEvent}>创建并写入</Button>
          </div>
        </div>
      </Dialog>

      <MapTilePicker
        open={tilePickOpen}
        mapId={mapId}
        value={createPos}
        title="选择新事件坐标"
        onClose={() => setTilePickOpen(false)}
        onPick={(pos) => setCreatePos(pos)}
      />
    </div>
  );
}


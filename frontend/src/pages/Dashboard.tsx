import { useEffect, useMemo, useState } from "react";
import {
  FolderOpen,
  RefreshCw,
  Search,
  Settings,
  Eye,
  EyeOff,
  Plus,
  Activity,
  ClipboardCopy,
  Trash2,
  CheckSquare,
  Square,
  Pencil,
  ChevronLeft,
  ChevronRight,
  History,
} from "lucide-react";
import { Events } from "@wailsio/runtime";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { VariableDialog } from "@/components/VariableDialog";
import { kindBadgeClass, kindLabel, cn } from "@/lib/utils";

import { AppShell } from "@/components/layout/AppShell";
import { motion } from "framer-motion";
import {
  AppService,
  ClipboardService,
  IndexService,
  ScanService,
} from "../../bindings/rpgScriptTool/internal/service";
import type {
  DashboardDTO,
  VariableSummary,
  Config,
  ScanStatus,
} from "../../bindings/rpgScriptTool/internal/model/models";

type OLEStatus = {
  dataObjectSource: string;
  dataObjectBytes: number;
  olePrivateSource: string;
  olePrivateBytes: number;
  userDir: string;
  canPerfect: boolean;
  injectMode: string;
};

import { FieldGuide } from '../components/FieldGuide';
import {Terrain} from './Explore';
import {picture,readScene,type Scene} from '../lib/journey';

export function ProjectCover({guide,fallback}:{guide:{root:string;maps:{id:number}[];atlas?:{system?:{Title1Name:string;Title2Name:string}}};fallback?:string}){
  const [art,setArt]=useState<string[]>([]);
  const [scene,setScene]=useState<Scene>();
  const {root,maps,atlas}=guide;
  const first=maps[0]?.id;
  useEffect(()=>{
    let live=true;
    setArt([]);setScene(undefined);
    Promise.all([picture(root,'titles2',atlas?.system?.Title2Name||''),picture(root,'titles1',atlas?.system?.Title1Name||'')]).then(async images=>{
      if(!live)return;
      if(images.some(Boolean)){setArt(images.filter(Boolean));return}
      if(first)try{const map=await readScene(root,first);if(live&&map.width&&map.height)setScene(map)}catch{/* 标题和地图不可用时保留目录名称 */}
    });
    return()=>{live=false};
  },[root,first,atlas?.system]);
  return <span className="project-stamp" style={art.length?{backgroundImage:art.map(src=>`url(${src})`).join(',')}:undefined}>{!art.length&&<>{scene&&<Terrain root={root} m={scene}/>}<span className="cover-name">{fallback||root.split(/[\\/]/).pop()}</span></>}</span>;
}

type DashProps = { onProject: (path: string) => void; guide: Omit<Parameters<typeof FieldGuide>[0],'settings'> };

export default function Dashboard({ onProject,guide }: DashProps) {
  const toast = useToast();

  const [dash, setDash] = useState<DashboardDTO | null>(null);
  const [vars, setVars] = useState<VariableSummary[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<VariableSummary | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [excludeText, setExcludeText] = useState("js/libs");
  const [manualName, setManualName] = useState("");
  const [scan, setScan] = useState<ScanStatus | null>(null);
  const [progress, setProgress] = useState({ scanned: 0, total: 0, currentFile: "" });
  const [ole, setOle] = useState<OLEStatus | null>(null);
  const [injectMode, setInjectMode] = useState("auto");
  const [capturing, setCapturing] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(60);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const [batchRenameOpen, setBatchRenameOpen] = useState(false);
  const [batchRenameTo, setBatchRenameTo] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [snapshots, setSnapshots] = useState<any[]>([]);

  const refresh = async () => {
    try {
      const [d, pageRes, st, c, oleSt] = await Promise.all([
        AppService.GetDashboard(),
        IndexService.ListVariablesPage(query, page, pageSize),
        ScanService.GetScanStatus(),
        AppService.GetConfig(),
        ClipboardService.GetOLEStatus().catch(() => null),
      ]);
      setDash(d as DashboardDTO);
      const pr: any = pageRes || {};
      setVars((pr.items as VariableSummary[]) || []);
      setTotal(pr.total || 0);
      setPages(pr.pages || 1);
      if (pr.page && pr.page !== page) setPage(pr.page);
      setScan(st as ScanStatus);
      setCfg(c as Config);
      if (c) {
        const ex = (c as Config).jsExclude || [];
        setExcludeText(ex.join("\n"));
        if ((c as Config).injectMode) {
          setInjectMode((c as Config).injectMode || "auto");
        }
      }
      if (oleSt) {
        setOle(oleSt as OLEStatus);
        if ((oleSt as OLEStatus).injectMode) {
          setInjectMode((oleSt as OLEStatus).injectMode);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    refresh();
    const off1 = Events.On("scan:progress", (ev: any) => {
      const data = ev?.data ?? ev;
      setProgress({
        scanned: data.scanned ?? 0,
        total: data.total ?? 0,
        currentFile: data.currentFile ?? "",
      });
    });
    const off2 = Events.On("scan:done", () => {
      refresh();
      toast.push("扫描完成", "ok");
    });
    const off3 = Events.On("index:updated", () => {
      refresh();
    });
    return () => {
      off1?.();
      off2?.();
      off3?.();
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [query]);

  useEffect(() => {
    const t = setTimeout(() => {
      IndexService.ListVariablesPage(query, page, pageSize)
        .then((pageRes: any) => {
          setVars((pageRes?.items as VariableSummary[]) || []);
          setTotal(pageRes?.total || 0);
          setPages(pageRes?.pages || 1);
        })
        .catch(console.error);
    }, 180);
    return () => clearTimeout(t);
  }, [query, page, pageSize]);

  const openProject = async () => {
    try {
      const path = await AppService.SelectProjectDir();
      if (!path) return;
      const d = await AppService.OpenProject(path);
      onProject(d.projectPath);
      setDash(d as DashboardDTO);
      toast.push("项目已打开，开始扫描…", "info");
      refresh();
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const doScan = async () => {
    try {
      await ScanService.StartFullScan();
      window.dispatchEvent(new Event('scan-started'));
      toast.push("全量扫描已启动", "info");
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const toggleWatch = async () => {
    try {
      if (dash?.watching) {
        await ScanService.StopWatch();
        window.dispatchEvent(new Event('watch-changed'));
        toast.push("已停止文件监听", "info");
      } else {
        await ScanService.StartWatch();
        window.dispatchEvent(new Event('watch-changed'));
        toast.push("已开启文件监听", "ok");
      }
      refresh();
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const saveSettings = async () => {
    try {
      const paths = excludeText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      await AppService.UpdateExcludePaths(paths);
      if (cfg?.clipboardFormat) {
        await AppService.SetClipboardFormat(cfg.clipboardFormat || "mz");
      }
      await ClipboardService.SetInjectMode(injectMode);
      setSettingsOpen(false);
      toast.push("设置已保存");
      refresh();
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const captureOLE = async () => {
    setCapturing(true);
    try {
      const res: any = await ClipboardService.CaptureOLEFromClipboard();
      if (res?.ok) {
        toast.push(res.message || "OLE 捕获成功", "ok");
      } else {
        toast.push(res?.message || "捕获失败，请先在 RM 中复制事件", "err");
      }
      const st = await ClipboardService.GetOLEStatus();
      setOle(st as OLEStatus);
    } catch (e) {
      toast.push(String(e), "err");
    } finally {
      setCapturing(false);
    }
  };

  const clearOLE = async () => {
    try {
      await ClipboardService.ClearCapturedOLE();
      toast.push("已清除用户捕获的 OLE bin，将使用内嵌默认或回退模式", "info");
      const st = await ClipboardService.GetOLEStatus();
      setOle(st as OLEStatus);
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const addManual = async () => {
    const name = manualName.trim();
    if (!name) {
      toast.push("请先输入变量名", "info");
      return;
    }
    try {
      await IndexService.UpsertManualVariable(name);
      setManualName("");
      toast.push(`已登记变量：${name}`);
      // 新变量引用数为 0，按频次排序会落到末页；登记后自动搜索定位到它，确保可见
      setPage(1);
      setQuery(name);
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const toggleSelect = (name: string) => {
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleSelectAllPage = () => {
    const names = vars.map((v) => v.name);
    const allSelected = names.length > 0 && names.every((n) => selectedNames.has(n));
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (allSelected) names.forEach((n) => next.delete(n));
      else names.forEach((n) => next.add(n));
      return next;
    });
  };

  const clearSelection = () => setSelectedNames(new Set());

  const batchDelete = async () => {
    const names = Array.from(selectedNames);
    if (!names.length) return;
    if (!confirm(`确认删除选中的 ${names.length} 个空变量？
仅允许删除无任何引用的变量；有引用的会拒绝。`)) return;
    try {
      const res: any = await IndexService.DeleteVariables(names);
      toast.push(`已删除 ${res?.deleted ?? 0} 个空变量`);
      clearSelection();
      setSelectMode(false);
      refresh();
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const batchRename = async () => {
    const names = Array.from(selectedNames);
    if (names.length !== 1) {
      toast.push("批量重命名请只选择 1 个变量（多选请逐个改名）", "err");
      return;
    }
    const next = batchRenameTo.trim();
    if (!next) return;
    try {
      const res: any = await IndexService.RenameVariable(names[0], next);
      const snap = res.snapshotId ? ` · 快照 #${res.snapshotId}` : "";
      const files = res.filesChanged ? ` · 写回 ${res.filesChanged} 文件/${res.replaceCount || 0} 处` : "";
      toast.push(`已重命名：${res.oldName} → ${res.newName}${files}${snap}`);
      setBatchRenameOpen(false);
      setBatchRenameTo("");
      clearSelection();
      setSelectMode(false);
      refresh();
    } catch (e) {
      toast.push(String(e), "err");
    }
  };

  const topMax = useMemo(() => {
    const tops = dash?.topVariables || [];
    return Math.max(1, ...tops.map((t) => t.callCount || 0));
  }, [dash]);

  // 调用类型占比：脚本(set/get/add) / 条件分支 / TE 开关，消费后端 kindStats。
  const kindBreakdown = useMemo(() => {
    const ks = dash?.kindStats || {};
    const script = (ks["script_set"] || 0) + (ks["script_get"] || 0) + (ks["script_add"] || 0);
    const cond = ks["condition"] || 0;
    const te = ks["te_switch"] || 0;
    return { script, cond, te, total: script + cond + te };
  }, [dash]);

  const scanning = dash?.scanning || scan?.scanning;

  return (
    <AppShell className="project-overview"
      header={
        <div className="project-banner">
          <ProjectCover guide={guide}/>
          <div className="mr-auto min-w-0">
            <small>当前工程</small><h1>{guide.root.split(/[\\/]/).pop()}</h1>
            <small>{guide.maps.length} 张地图 · {guide.atlas?.links?.length??'—'} 条索引指令</small>
          </div>
          <Button variant="outline" size="sm" onClick={openProject}>
            <FolderOpen className="h-4 w-4" /> 打开项目
          </Button>
          <Button size="sm" onClick={doScan} disabled={!dash?.projectPath || !!scanning}>
            <RefreshCw className={cn("h-4 w-4", scanning && "animate-spin")} /> 扫描
          </Button>
          <Button variant="secondary" size="sm" onClick={toggleWatch} disabled={!dash?.projectPath}>
            {dash?.watching ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {dash?.watching ? "停止监听" : "开启监听"}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSettingsOpen(true);
              ClipboardService.GetOLEStatus()
                .then((st) => {
                  setOle(st as OLEStatus);
                  if ((st as OLEStatus).injectMode) setInjectMode((st as OLEStatus).injectMode);
                })
                .catch(() => {});
              IndexService.ListSnapshots()
                .then((list) => setSnapshots((list as any[]) || []))
                .catch(() => setSnapshots([]));
            }}
          >
            <Settings className="h-4 w-4" /> <span id="overview-settings">设置</span>
          </Button>
        </div>
      }
      mainClassName="p-4 sm:p-5"
    >
        {!dash?.projectPath ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex h-[70vh] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6"
          >
            <Activity className="mb-3 h-10 w-10 text-primary" />
            <h2 className="text-lg font-semibold text-card-foreground">选择 RPG Maker 项目</h2>
            <p className="mt-1 max-w-md text-center text-sm text-muted-foreground">
              需要包含 data/ 与 js/ 目录，以及 data/MapInfos.json。打开后将自动扫描 $hypmod 与 TE 引用。
            </p>
            <Button className="mt-5" onClick={openProject}>
              <FolderOpen className="h-4 w-4" /> 选择项目目录
            </Button>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="overview-sheet mx-auto flex flex-col"
          >
            <FieldGuide {...guide} settings={()=>document.getElementById('overview-settings')?.click()}/>
            <details><summary className="cursor-pointer py-3">工程统计与引用分布</summary>
            <div className="overview-stats grid">
              <Card>
                <CardHeader>
                  <CardTitle>工程信息</CardTitle>
                  {dash.watching && (
                    <Badge className="border-success-border bg-success-bg text-success-fg">监听中</Badge>
                  )}
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-muted-foreground">
                  <p className="truncate" title={dash.projectPath}>
                    <span className="text-muted-foreground">路径 </span>
                    {dash.projectPath}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Stat label="变量" value={dash.variableCount} />
                    <Stat label="引用" value={dash.callCount} />
                    <Stat label="文件" value={dash.fileCount} />
                    <Stat label="扫描" value={dash.lastScanAt || "—"} small />
                  </div>
                  {scanning && (
                    <div className="pt-2">
                      <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                        <span>
                          扫描中 {progress.scanned}/{progress.total || "?"}
                        </span>
                        <span className="truncate max-w-[50%]">{progress.currentFile}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{
                            width: `${
                              progress.total
                                ? Math.min(100, (progress.scanned / progress.total) * 100)
                                : 15
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="md:col-span-2">
                <CardHeader>
                  <CardTitle>常用变量</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {(dash.topVariables || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">暂无数据</p>
                  ) : (
                    (dash.topVariables || []).map((v) => (
                      <button
                        key={v.name}
                        className="flex w-full items-center gap-3 text-left"
                        onClick={() => setSelected(v)}
                      >
                        <span className="w-28 truncate text-xs font-medium text-foreground">
                          {v.name}
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-sky-600 dark:bg-sky-400"
                            style={{ width: `${(v.callCount / topMax) * 100}%` }}
                          />
                        </div>
                        <span className="w-8 text-right text-xs text-muted-foreground">{v.callCount}</span>
                      </button>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card className="md:col-span-3">
                <CardHeader>
                  <CardTitle>引用分布</CardTitle>
                </CardHeader>
                <CardContent>
                  {kindBreakdown.total === 0 ? (
                    <p className="text-sm text-muted-foreground">暂无数据</p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                        {[
                          { key: "script", label: "脚本调用", count: kindBreakdown.script, cls: "bg-violet-500" },
                          { key: "cond", label: "条件分支", count: kindBreakdown.cond, cls: "bg-emerald-500" },
                          { key: "te", label: "TE 开关", count: kindBreakdown.te, cls: "bg-blue-500" },
                        ]
                          .filter((s) => s.count > 0)
                          .map((s) => (
                            <div
                              key={s.key}
                              className={cn("h-full", s.cls)}
                              style={{ width: `${(s.count / kindBreakdown.total) * 100}%` }}
                              title={`${s.label} ${s.count}`}
                            />
                          ))}
                      </div>
                      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                        {[
                          { label: "脚本调用", count: kindBreakdown.script, dot: "bg-violet-500" },
                          { label: "条件分支", count: kindBreakdown.cond, dot: "bg-emerald-500" },
                          { label: "TE 开关", count: kindBreakdown.te, dot: "bg-blue-500" },
                        ].map((s) => (
                          <span key={s.label} className="flex items-center gap-1.5 text-muted-foreground">
                            <span className={cn("h-2 w-2 rounded-full", s.dot)} />
                            {s.label}
                            <span className="font-medium text-foreground">{s.count}</span>
                            <span>({Math.round((s.count / kindBreakdown.total) * 100)}%)</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            </details>
            <details><summary>变量管理</summary><Card>
              <CardHeader className="flex-wrap gap-3">
                <CardTitle>变量管理</CardTitle>
                <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                  <div className="relative min-w-[200px] max-w-sm flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      className="pl-8"
                      placeholder="搜索变量名 / 曾用名 / 拼音…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <Input
                      className="w-40"
                      placeholder="新建变量名"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addManual()}
                    />
                    <Button size="sm" variant="secondary" onClick={addManual}>
                      <Plus className="h-4 w-4" /> 登记
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    variant={selectMode ? "default" : "outline"}
                    onClick={() => {
                      setSelectMode((v) => !v);
                      if (selectMode) clearSelection();
                    }}
                  >
                    {selectMode ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                    {selectMode ? "选择中" : "多选"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {selectMode && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-accent/60 px-3 py-2">
                    <Button size="sm" variant="outline" onClick={toggleSelectAllPage}>
                      本页全选
                    </Button>
                    <span className="text-xs text-muted-foreground">已选 {selectedNames.size} 项</span>
                    <div className="ml-auto flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={selectedNames.size !== 1}
                        onClick={() => {
                          const only = Array.from(selectedNames)[0] || "";
                          setBatchRenameTo(only);
                          setBatchRenameOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" /> 重命名
                      </Button>
                      <Button size="sm" variant="danger" disabled={!selectedNames.size} onClick={batchDelete}>
                        <Trash2 className="h-3.5 w-3.5" /> 删除
                      </Button>
                      <Button size="sm" variant="ghost" onClick={clearSelection}>
                        清空
                      </Button>
                    </div>
                  </div>
                )}

                {vars.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">没有匹配的变量</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {vars.map((v) => {
                      const checked = selectedNames.has(v.name);
                      return (
                        <div
                          key={v.name}
                          className={cn(
                            "group relative rounded-xl border bg-gradient-to-br from-card to-muted/40 p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
                            checked ? "border-primary ring-2 ring-ring" : "border-border hover:border-primary/30"
                          )}
                        >
                          {selectMode && (
                            <button
                              type="button"
                              className="absolute left-2 top-2 z-10 rounded bg-card/90 p-0.5"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelect(v.name);
                              }}
                            >
                              {checked ? (
                                <CheckSquare className="h-4 w-4 text-primary" />
                              ) : (
                                <Square className="h-4 w-4 text-muted-foreground" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            className={cn("w-full text-left", selectMode && "pl-5")}
                            onClick={() => {
                              if (selectMode) toggleSelect(v.name);
                              else setSelected(v);
                            }}
                          >
                            <div className="mb-2 flex items-start justify-between gap-2">
                              <span className="line-clamp-2 text-sm font-semibold text-card-foreground">
                                {v.name}
                              </span>
                              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-primary">
                                {v.callCount}
                              </span>
                            </div>
                            {(v.previousNames || []).length > 0 && (
                              <div className="mb-1.5 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                                <History className="h-3 w-3 shrink-0" />
                                <span className="truncate">曾用：{(v.previousNames || []).join("、")}</span>
                              </div>
                            )}
                            <div className="mb-2 flex flex-wrap gap-1">
                              {(v.kinds || []).slice(0, 4).map((k) => (
                                <Badge key={String(k)} className={kindBadgeClass(String(k))}>
                                  {kindLabel(String(k))}
                                </Badge>
                              ))}
                              {v.manual && (
                                <Badge className="border-border bg-muted text-muted-foreground">
                                  手工
                                </Badge>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              估值 {v.estValue || "—"} · Set {v.setCount} · Cond {v.condCount} · TE{" "}
                              {v.teCount}
                            </p>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <p className="text-xs text-muted-foreground">
                    共 {total} 个变量 · 每页 {pageSize} · 第 {page}/{pages} 页
                  </p>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" /> 上一页
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page >= pages}
                      onClick={() => setPage((p) => Math.min(pages, p + 1))}
                    >
                      下一页 <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card></details>
          </motion.div>
        )}

      <VariableDialog
        open={!!selected}
        variable={selected}
        onClose={() => setSelected(null)}
        onRenamed={() => {
          setSelected(null);
          refresh();
        }}
      />

      <Dialog open={batchRenameOpen} onClose={() => setBatchRenameOpen(false)} title="重命名变量">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            将写回 RPG Maker 工程源文件中的变量名，并建立快照以便回退；同时更新索引与曾用名。
          </p>
          <Input
            value={batchRenameTo}
            onChange={(e) => setBatchRenameTo(e.target.value)}
            placeholder="新变量名"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBatchRenameOpen(false)}>取消</Button>
            <Button onClick={batchRename}>确认重命名</Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} title="设置">
        <div className="space-y-5">
          <label className="block space-y-1 text-sm text-foreground">
            JS 排除路径（每行一个，相对项目根）
            <textarea
              className="min-h-[100px] w-full rounded-lg border border-input bg-card p-3 font-mono text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring"
              value={excludeText}
              onChange={(e) => setExcludeText(e.target.value)}
            />
          </label>

          <label className="block space-y-1 text-sm text-foreground">
            剪贴板事件格式
            <select
              className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground"
              value={cfg?.clipboardFormat || "mz"}
              onChange={(e) =>
                setCfg((c) => ({ ...(c as Config), clipboardFormat: e.target.value }))
              }
            >
              <option value="mz">RPG Maker MZ</option>
              <option value="mv" disabled>
                RPG Maker MV（预留）
              </option>
            </select>
          </label>

          <div className="rounded-xl border border-border bg-muted/80 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-card-foreground">OLE 剪贴板注入</h4>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  DataObject / Ole Private Data 可能随 RM 会话变化。请在 RPG Maker
                  事件编辑器中选中任意命令并 <b>Ctrl+C</b>，再点击下方「从剪贴板捕获」。
                  无有效 bin 时自动使用回退注入（仅事件格式 + 文本）。
                </p>
              </div>
              {ole?.canPerfect ? (
                <Badge className="shrink-0 border-success-border bg-success-bg text-success-fg">
                  完美注入可用
                </Badge>
              ) : (
                <Badge className="shrink-0 border-amber-300/50 dark:border-amber-700 bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                  回退模式
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <div className="rounded-lg bg-card px-2.5 py-2 border border-border">
                <div className="text-[10px] uppercase text-muted-foreground">DataObject</div>
                <div className="font-medium">
                  {ole?.dataObjectSource || "—"} · {ole?.dataObjectBytes ?? 0} B
                </div>
              </div>
              <div className="rounded-lg bg-card px-2.5 py-2 border border-border">
                <div className="text-[10px] uppercase text-muted-foreground">Ole Private</div>
                <div className="font-medium">
                  {ole?.olePrivateSource || "—"} · {ole?.olePrivateBytes ?? 0} B
                </div>
              </div>
            </div>

            {ole?.userDir && (
              <p className="truncate text-[11px] text-muted-foreground" title={ole.userDir}>
                存储：{ole.userDir}
              </p>
            )}

            <label className="block space-y-1 text-sm text-foreground">
              注入策略
              <select
                className="h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground"
                value={injectMode}
                onChange={(e) => setInjectMode(e.target.value)}
              >
                <option value="auto">自动（有 bin 用完美，否则回退）</option>
                <option value="perfect">强制完美 OLE（需有效 bin）</option>
                <option value="fallback">强制回退（huitui 纯净注入）</option>
              </select>
            </label>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={captureOLE} disabled={capturing}>
                <ClipboardCopy className="h-4 w-4" />
                {capturing ? "捕获中…" : "从剪贴板捕获 OLE"}
              </Button>
              <Button size="sm" variant="outline" onClick={clearOLE}>
                <Trash2 className="h-4 w-4" /> 清除用户 bin
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-card-foreground">改写快照 / 回退</h4>
                <p className="mt-1 text-xs text-muted-foreground">
                  重命名写回源文件前会自动建立快照（SQLite 缓存文件原文）。可一键回退。
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  IndexService.ListSnapshots()
                    .then((list) => setSnapshots((list as any[]) || []))
                    .catch(() => {})
                }
              >
                刷新
              </Button>
            </div>
            {snapshots.length === 0 ? (
              <p className="text-xs text-muted-foreground">暂无快照</p>
            ) : (
              <ul className="max-h-48 space-y-2 overflow-auto">
                {snapshots.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground truncate">#{s.id} · {s.summary || s.kind}</div>
                      <div className="text-muted-foreground">
                        {s.createdAt} · {s.fileCount} 文件 · {s.replaceCount} 处
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        if (!confirm(`确认回退快照 #${s.id}？\n将用快照中的原文覆盖当前工程文件。`)) return;
                        try {
                          const res: any = await IndexService.RollbackSnapshot(s.id);
                          toast.push(res?.message || "回退完成");
                          const list = await IndexService.ListSnapshots();
                          setSnapshots((list as any[]) || []);
                          refresh();
                        } catch (e) {
                          toast.push(String(e), "err");
                        }
                      }}
                    >
                      回退
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await IndexService.DeleteSnapshot(s.id);
                          setSnapshots((prev) => prev.filter((x) => x.id !== s.id));
                        } catch (e) {
                          toast.push(String(e), "err");
                        }
                      }}
                    >
                      删除记录
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSettingsOpen(false)}>
              取消
            </Button>
            <Button onClick={saveSettings}>保存</Button>
          </div>
        </div>
      </Dialog>
    </AppShell>
  );
}

function Stat({
  label,
  value,
  small,
}: {
  label: string;
  value: string | number;
  small?: boolean;
}) {
  return (
    <div className="rounded-lg bg-muted px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("font-semibold text-card-foreground", small ? "text-xs" : "text-lg")}>
        {value}
      </div>
    </div>
  );
}

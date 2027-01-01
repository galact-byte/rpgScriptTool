import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Globe2, Network, Search, Sparkles } from "lucide-react";
import type {
  RelationPage,
  VariableCall,
  VariableSummary,
} from "../../bindings/rpgScriptTool/internal/model/models";
import { IndexService } from "../../bindings/rpgScriptTool/internal/service";
import { useWorkspaceValue } from "../hooks/useWorkspaceValue";
import { RelationMap } from "./RelationMap";

type Props = {
  projectRoot: string;
  version: number;
  variables: VariableSummary[];
  jump: (c: VariableCall) => void;
};

const batch = 60;

export function RelationBrowser({ projectRoot, version, variables, jump }: Props) {
  const [group, setGroup] = useWorkspaceValue<string>(projectRoot, "relationGroup", "");
  const [focus, setFocus] = useWorkspaceValue<string>(projectRoot, "relationVariable", "");
  const [groupPage, setGroupPage] = useWorkspaceValue<number>(projectRoot, "relationGroupPage", 0);
  const [variablePage, setVariablePage] = useWorkspaceValue<number>(
    projectRoot,
    "relationVariablePage",
    0
  );
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(batch);
  const [data, setData] = useState<RelationPage>();
  const [loaded, setLoaded] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const directory = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);

  const page = focus ? variablePage : groupPage;
  const scope = focus ? `v:${focus}` : group ? `g:${group}` : "all";
  const requestKey = `${projectRoot}|${version}|${group}|${focus}|${page}`;

  useEffect(() => {
    let live = true;
    setError("");
    IndexService.RelationPage(projectRoot, group, focus, page)
      .then((next) => {
        if (!live) return;
        setData(next);
        setLoaded(requestKey);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [projectRoot, version, group, focus, page, retry, requestKey]);

  const openGroup = (next: string) => {
    setGroup(next);
    setFocus("");
    setGroupPage(0);
  };
  const selectVariable = (next: string) => {
    setFocus(next);
    setVariablePage(0);
  };

  useEffect(() => {
    if (data?.groups?.length && !group && !focus && directory.current) {
      directory.current.scrollTop = scroll.current;
    }
  }, [data?.groups?.length, group, focus]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <p role="alert" className="text-sm text-danger-fg">
          {error}
        </p>
        <button
          type="button"
          onClick={() => setRetry((n) => n + 1)}
          className="rounded-lg border border-border bg-card px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
        >
          重试加载
        </button>
      </div>
    );
  }

  if (!data || loaded !== requestKey) {
    return (
      <div className="studio-dot-grid flex h-full items-center justify-center">
        <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card/90 px-4 py-2.5 text-sm text-muted-foreground shadow-md backdrop-blur">
          <Network className="h-4 w-4 animate-pulse text-primary" />
          正在构建关系图谱…
        </div>
      </div>
    );
  }

  const back = (group || focus) && (
    <button
      type="button"
      onClick={() => {
        if (focus && group) {
          setFocus("");
        } else {
          openGroup("");
        }
      }}
      className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition hover:bg-muted"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      返回
    </button>
  );

  if ((data.groups?.length ?? 0) > 0 && !group && !focus) {
    const term = query.trim().toLowerCase();
    const groups = data.groups ?? [];
    const matches = groups.filter((g) => !term || g.title.toLowerCase().includes(term));
    const names = term
      ? variables.filter((v) =>
          [v.name, ...(v.previousNames || [])].join(" ").toLowerCase().includes(term)
        )
      : [];

    return (
      <section className="studio-ambient flex h-full flex-col overflow-hidden bg-background">
        <header className="border-b border-border bg-card/70 px-6 py-5 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Network className="h-4 w-4" />
                </span>
                <h1 className="text-lg font-semibold tracking-tight text-foreground">
                  变量与来源关系图谱
                </h1>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                工程共索引 <strong className="font-mono text-foreground">{data.total}</strong> 条引用关系 · 选择任意来源或跨地图变量展开局部关系图
              </p>
            </div>
            <label className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                placeholder="搜索地图、公共事件、JS 文件或变量名..."
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(batch);
                  if (directory.current) directory.current.scrollTop = 0;
                }}
                className="h-9 w-full rounded-xl border border-input bg-[var(--bg-subtle)] pl-9 pr-3 text-sm text-foreground outline-none transition focus:border-primary focus:bg-card focus:ring-2 focus:ring-ring"
              />
            </label>
          </div>
        </header>

        <div
          ref={directory}
          className="min-h-0 flex-1 overflow-y-auto px-6 py-5"
          onScroll={(e) => {
            scroll.current = e.currentTarget.scrollTop;
          }}
        >
          <div className="mx-auto max-w-5xl space-y-6">
            {names.length > 0 && (
              <div>
                <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  跨地图变量 · {names.length}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {names.slice(0, limit).map((v) => (
                    <button
                      key={v.name}
                      type="button"
                      onClick={() => selectVariable(v.name)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-3 text-left transition hover:border-primary/50 hover:bg-[var(--card-elevated)]"
                    >
                      <span className="truncate text-sm font-semibold text-foreground">
                        {v.name}
                      </span>
                      <span className="shrink-0 rounded-md bg-primary/12 px-2 py-0.5 font-mono text-[11px] font-medium text-primary">
                        {v.callCount} 处
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {matches.length > 0 && (
              <div>
                <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Globe2 className="h-3.5 w-3.5 text-sky-400" />
                  引用来源 · {matches.length}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {matches.slice(0, limit).map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => openGroup(g.key)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-3 text-left transition hover:border-primary/50 hover:bg-[var(--card-elevated)]"
                    >
                      <span className="truncate text-sm font-medium text-foreground">
                        {g.title}
                      </span>
                      <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                        {g.count} 条
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!matches.length && !names.length && (
              <div className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
                没有匹配的来源或变量。
              </div>
            )}

            {Math.max(names.length, matches.length) > limit && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + batch)}
                  className="rounded-xl border border-border bg-card px-5 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  显示更多
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  const setPage = focus ? setVariablePage : setGroupPage;

  return (
    <RelationMap
      key={requestKey}
      projectRoot={projectRoot}
      focus={focus}
      choose={selectVariable}
      jump={jump}
      calls={data.calls ?? []}
      scope={scope}
      page={page}
      controls={
        <div className="flex flex-wrap items-center gap-2">
          {back}
          {focus && group && (
            <button
              type="button"
              onClick={() => openGroup("")}
              className="inline-flex h-7 items-center rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              全图
            </button>
          )}
          <strong className="max-w-[260px] truncate text-sm font-semibold text-foreground" title={data.title}>
            {data.title || "全图关系"}
          </strong>
          <span className="h-3.5 w-px bg-border" />
          {data.pages > 1 ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="上一页"
                disabled={!page}
                onClick={() => setPage(page - 1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-card text-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1.5 font-mono text-xs tabular-nums text-muted-foreground">
                {data.start + 1}–{data.start + data.calls.length} / {data.total}
              </span>
              <button
                type="button"
                aria-label="下一页"
                disabled={page + 1 >= data.pages}
                onClick={() => setPage(page + 1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-card text-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {data.total} 条关系
            </span>
          )}
        </div>
      }
    />
  );
}

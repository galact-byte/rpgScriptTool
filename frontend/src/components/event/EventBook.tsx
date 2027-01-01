import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CONTENT_TRANSITION,
  SPRING_INDICATOR,
  SPRING_PANEL,
} from '../../lib/motion';
import {
  ChevronDown,
  ChevronRight,
  Code,
  FileText,
  GitBranch,
  MapPinned,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Search,
  Workflow,
  X,
} from 'lucide-react';
import type { EventDetail, MapEventTile, NamedID } from '../../../bindings/rpgScriptTool/internal/model/models';
import { EventService } from '../../../bindings/rpgScriptTool/internal/service';
import { cmdPreview } from './commandPreview';
import { cmdLabel } from './commandCatalog';
import { parameter } from './HypParameter';
import { useWorkspaceValue } from '../../hooks/useWorkspaceValue';
import { draftFrame, hasDraft, rememberPreview } from './useEventDraft';
import { Select } from '../ui/Input';

type Props = {
  root: string;
  maps: NamedID[];
  map: number;
  events: MapEventTile[];
  recent?: number;
  select: (map: number, event?: number) => void;
  edit: (detail: EventDetail, page: number, line: number, direct: boolean) => void;
  canvas: () => void;
  version: number;
  editing: boolean;
};

export function EventBook({ root, maps, map, events, recent, select, edit, canvas, version, editing }: Props) {
  const event = events.find((e) => e.eventId === recent) ?? events[0];
  const id = event?.eventId;
  const picker = useRef<HTMLDialogElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [filter, setFilter] = useState('');
  const [query, search] = useState('');
  const [raw, setRaw] = useWorkspaceValue<boolean>(root, 'raw', false);
  const [page, setPage] = useState(0);
  const [line, setLine] = useState(0);
  const [disk, setDisk] = useState<EventDetail>();
  const [error, setError] = useState('');
  const [retry, refresh] = useState(0);
  const name = maps.find((m) => m.id === map)?.name || `地图 ${map}`;

  useEffect(() => {
    search('');
  }, [map, id]);

  useEffect(() => {
    if (editing) return;
    setDisk(undefined);
    setError('');
    if (!id) return;
    let live = true;
    EventService.GetEventDetail(map, id)
      .then((d) => {
        if (!live) return;
        const last = draftFrame(root, d);
        setDisk(d);
        setPage(last.page);
        setLine(last.line);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [map, id, root, version, retry, editing]);

  const detail = disk?.mapId === map && disk.eventId === id ? draftFrame(root, disk).value : undefined;
  const commands = detail?.pages?.[page]?.list ?? [];
  const rows = commands.flatMap((c, i) => {
    if (!c.code) return [];
    const item = parameter(c);
    const label = item?.te ? 'TE 判断' : cmdLabel(c.code);
    const source = [355, 655, 108, 408, 401, 405].includes(c.code)
      ? String(c.parameters?.[0] ?? '')
      : JSON.stringify(c.parameters);
    const readable = item?.label ?? cmdPreview(c, maps, [], null, null);
    if (!`${label} ${readable} ${source}`.toLowerCase().includes(query.trim().toLowerCase())) return [];
    return [{ i, c, label, source, text: raw ? source : readable || source }];
  });
  const current = rows.find((r) => r.i === line) ?? rows[0];

  useEffect(() => {
    if (!disk || editing) return;
    document.querySelector('[data-preview-line][aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  }, [disk, editing, page]);

  const match = (s: string) => s.toLowerCase().includes(filter.trim().toLowerCase());
  const mapList = maps.filter((m) => match(`${m.id} ${m.name}`));
  const eventList = events.filter((e) => match(`${e.eventId} ${e.name}`));
  const sidebarEvents = events.filter((e) =>
    `${e.eventId} ${e.name} ${e.x},${e.y}`.toLowerCase().includes(sidebarFilter.trim().toLowerCase())
  );

  function pick(m: number, e?: number) {
    picker.current?.close();
    select(m, e);
  }
  function openPicker() {
    setFilter('');
    picker.current?.showModal();
    picker.current?.querySelector('input')?.focus();
  }

  return (
    <main className="studio-layout">
      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <motion.aside
            key="studio-sidebar"
            className="studio-sidebar"
            aria-label="地图与事件导航"
            initial={{ width: 0, opacity: 0, marginRight: -12 }}
            animate={{ width: 260, opacity: 1, marginRight: 0 }}
            exit={{ width: 0, opacity: 0, marginRight: -12 }}
            transition={SPRING_PANEL}
          >
            <div className="flex h-full w-[260px] min-h-0 flex-col">
              <div className="studio-sidebar-head">
                <div className="studio-sidebar-label">
                  <span>当前地图</span>
                  <span>{maps.length} 张</span>
                </div>
                <Select
                  className="h-9 font-semibold"
                  aria-label="切换地图"
                  searchable
                  searchPlaceholder="搜索地图名称或编号…"
                  value={String(map)}
                  onChange={(e) => {
                    setSidebarFilter('');
                    select(Number(e.target.value));
                  }}
                >
                  {maps.map((m) => (
                    <option key={m.id} value={m.id}>
                      #{String(m.id).padStart(3, '0')} {m.name || '未命名地图'}
                    </option>
                  ))}
                </Select>
                <div className="studio-search-box">
                  <Search size={14} />
                  <input
                    placeholder={`筛选事件 (${events.length})…`}
                    value={sidebarFilter}
                    onChange={(e) => setSidebarFilter(e.target.value)}
                  />
                  {sidebarFilter && (
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="清空筛选"
                      onClick={() => setSidebarFilter('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div className="studio-event-list">
                {sidebarEvents.length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    {events.length ? '无匹配事件' : '当前地图暂无事件'}
                  </p>
                ) : (
                  sidebarEvents.map((e) => {
                    const draft = hasDraft(root, map, e.eventId);
                    const active = e.eventId === id;
                    return (
                      <button
                        key={e.eventId}
                        type="button"
                        className="studio-event-item"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => select(map, e.eventId)}
                      >
                        {active && (
                          <motion.span
                            layoutId="event-active-bar"
                            className="active-left-bar"
                            transition={SPRING_INDICATOR}
                            aria-hidden="true"
                          />
                        )}
                        <span className="studio-event-id">#{String(e.eventId).padStart(2, '0')}</span>
                        <span className="studio-event-name">{e.name || '未命名事件'}</span>
                        {draft ? (
                          <span className="studio-draft-dot" title="有已暂存的修改" />
                        ) : (
                          <span className="studio-event-meta">
                            {e.x},{e.y}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <section className="book-sheet">
        <header className="book-sheet-header">
          <button
            type="button"
            className="star-icon-btn"
            title={sidebarOpen ? '收起导航栏' : '展开导航栏'}
            onClick={() => setSidebarOpen((v) => !v)}
          >
            {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
          </button>

          <button
            type="button"
            className="book-breadcrumb"
            onClick={openPicker}
            aria-label="选择地图或事件"
            title="快速选择地图或事件"
          >
            <MapPinned size={16} className="text-primary shrink-0" />
            <span>{name}</span>
            <ChevronDown size={14} className="text-muted-foreground shrink-0" />
          </button>

          {event && (
            <>
              <ChevronRight size={14} className="text-muted-foreground shrink-0" />
              <button
                type="button"
                className="book-breadcrumb"
                title="切换事件"
                onClick={openPicker}
              >
                <span>{detail?.name || event.name || `事件 #${id}`}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  ({event.x}, {event.y})
                </span>
              </button>
            </>
          )}

          {id && hasDraft(root, map, id) && (
            <span className="book-draft-pill">
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              已暂存
            </span>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button type="button" className="book-secondary-btn" onClick={canvas}>
              <Workflow size={15} />
              事件画布
            </button>
            <button
              type="button"
              className="book-primary"
              disabled={!detail}
              onClick={() => disk && edit(disk, page, current?.i ?? 0, false)}
            >
              <Pencil size={14} />
              编辑事件
            </button>
          </div>
        </header>

        <div className="book-controls">
          <div className="studio-search-box" style={{ width: 'clamp(180px, 24vw, 340px)' }}>
            <Search size={14} />
            <input
              placeholder="在当前事件指令中查找…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground"
                aria-label="清空查找"
                onClick={() => search('')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <span className="text-xs font-medium text-muted-foreground">
            共 {rows.length} 条指令
          </span>

          <div className="book-switch" role="group" aria-label="显示模式">
            {['易读', '原文'].map((s, i) => {
              const active = raw === !!i;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRaw(!!i)}
                >
                  {active && (
                    <motion.span
                      layoutId="raw-mode-pill"
                      className="switch-active-pill"
                      transition={SPRING_INDICATOR}
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{s}</span>
                </button>
              );
            })}
          </div>
        </div>

        {(detail?.pages?.length ?? 0) > 1 && (
          <div className="book-pages">
            {detail!.pages!.map((_, i) => {
              const active = page === i;
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setPage(i);
                    setLine(0);
                    search('');
                    if (disk) rememberPreview(root, disk, i, 0);
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="event-page-pill"
                      className="page-active-pill"
                      transition={SPRING_INDICATOR}
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">第 {i + 1} 页</span>
                </button>
              );
            })}
          </div>
        )}

        <motion.div
          className="book-lines"
          key={`${map}:${id}:${page}`}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={CONTENT_TRANSITION}
        >
          {error ? (
            <div className="book-empty-msg" role="alert">
              <p className="text-destructive">{error}</p>
              <button type="button" className="book-secondary-btn" onClick={() => refresh((n) => n + 1)}>
                重新读取
              </button>
            </div>
          ) : !event ? (
            <div className="book-empty-msg">
              <p>当前地图还没有事件。</p>
              <button type="button" className="book-secondary-btn" onClick={openPicker}>
                切换地图
              </button>
            </div>
          ) : !detail ? (
            <div className="book-empty-msg">读取事件中…</div>
          ) : (
            !rows.length && (
              <div className="book-empty-msg">
                {query ? '本页没有匹配的指令。' : '本页还没有指令。'}
              </div>
            )
          )}

          {rows.map(({ i, c, label, text }) => {
            const active = current?.i === i;
            return (
            <div
              key={i}
              data-preview-line={i}
              className="book-line"
              aria-current={active}
            >
              {active && (
                <motion.span
                  layoutId="command-active-bar"
                  className="active-left-bar"
                  transition={SPRING_INDICATOR}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                className="book-command"
                onClick={() => {
                  setLine(i);
                  if (disk) rememberPreview(root, disk, page, i);
                }}
                onDoubleClick={() => disk && edit(disk, page, i, c.code !== 505)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && disk) edit(disk, page, i, c.code !== 505);
                }}
              >
                <small>{String(i + 1).padStart(2, '0')}</small>
                <b data-code={c.code} style={{ paddingLeft: Math.min(5, c.indent || 0) * 12 }}>
                  {c.code === 111 ? (
                    <GitBranch size={14} />
                  ) : c.code === 355 || c.code === 655 ? (
                    <Code size={14} />
                  ) : c.code === 108 || c.code === 408 ? (
                    <FileText size={14} />
                  ) : (
                    <MessageSquare size={14} />
                  )}
                  {label}
                </b>
                <span>{text}</span>
              </button>
              <AnimatePresence>
                {active && (
                  <motion.button
                    type="button"
                    className="book-edit"
                    initial={{ opacity: 0, scale: 0.92, x: 4 }}
                    animate={{ opacity: 1, scale: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.92, x: 4 }}
                    transition={{ duration: 0.12 }}
                    onClick={() => disk && edit(disk, page, i, c.code !== 505)}
                  >
                    编辑
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
            );
          })}
        </motion.div>

        {current && (
          <footer>
            <Code size={15} className="text-primary shrink-0" />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${current.i}:${current.source}`}
                className="flex min-w-0 flex-1 items-center gap-2.5"
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.1 }}
              >
                <span className="font-mono text-xs font-semibold shrink-0">第 {current.i + 1} 行</span>
                <code title={current.source}>{current.source}</code>
              </motion.div>
            </AnimatePresence>
            <small className="hidden sm:inline shrink-0">双击或 Enter 编辑</small>
          </footer>
        )}
      </section>

      <dialog ref={picker} className="star-dialog book-picker" aria-label="地图与事件">
        <header>
          <Search size={17} className="text-muted-foreground" />
          <input
            placeholder="搜索地图或事件名称 / ID…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button type="button" aria-label="关闭" onClick={() => picker.current?.close()}>
            <X size={17} />
          </button>
        </header>
        {!mapList.length && !eventList.length && (
          <p className="py-8 text-center text-sm text-muted-foreground">没有匹配的地图或事件</p>
        )}
        <div className="book-columns">
          <section>
            <h3>地图 ({mapList.length})</h3>
            {mapList.map((m) => (
              <button
                key={m.id}
                type="button"
                className="star-row"
                aria-current={m.id === map}
                onClick={() => pick(m.id)}
              >
                <small className="font-mono">#{m.id}</small>
                <strong>{m.name || '未命名地图'}</strong>
              </button>
            ))}
          </section>
          <section>
            <h3>
              {name} · 事件 ({eventList.length})
            </h3>
            {eventList.map((e) => (
              <button
                key={e.eventId}
                type="button"
                className="star-row"
                aria-current={e.eventId === id}
                onClick={() => pick(map, e.eventId)}
              >
                <small className="font-mono">#{e.eventId}</small>
                <strong>{e.name || '未命名事件'}</strong>
                <small>{hasDraft(root, map, e.eventId) ? '已暂存' : `${e.x}, ${e.y}`}</small>
              </button>
            ))}
          </section>
        </div>
      </dialog>
    </main>
  );
}

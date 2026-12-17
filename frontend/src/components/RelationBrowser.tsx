import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { RelationPage, VariableCall, VariableSummary } from '../../bindings/rpgScriptTool/internal/model/models';
import { IndexService } from '../../bindings/rpgScriptTool/internal/service';
import { useWorkspaceValue } from '../hooks/useWorkspaceValue';
import { RelationMap } from './RelationMap';

interface Props {
  projectRoot: string;
  focus: string;
  choose: (name: string) => void;
  jump: (call: VariableCall) => void;
  variables: VariableSummary[];
  version: number;
}

const batch = 60;

export function RelationBrowser({ projectRoot, focus, choose, jump, variables, version }: Props) {
  const [group, setGroup] = useWorkspaceValue<string>(projectRoot, 'relationGroup', '');
  const [groupPage, setGroupPage] = useWorkspaceValue<number>(projectRoot, 'relationPage', 0);
  const [variablePage, setVariablePage] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(batch);
  const scroll = useRef(0);
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{key: string; data?: RelationPage; error?: string}>();
  const scope = focus ? '' : group;
  const page = focus ? variablePage : groupPage;
  const requestKey = JSON.stringify([projectRoot, scope, focus, page, version, retry]);
  const current = response?.key === requestKey ? response : undefined;
  const data = current?.data;
  const directory = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const request = IndexService.RelationPage(projectRoot, scope, focus, page);
    request.then(result => {
      if (live) setResponse({key: requestKey, data: result});
    }).catch(error => {
      if (live) setResponse({key: requestKey, error: String(error) || '读取失败'});
    });
    return () => { live = false; request.cancel?.(); };
  }, [requestKey, projectRoot, scope, focus, page]);
  useEffect(() => {
    if (data?.groups?.length && directory.current) directory.current.scrollTop = scroll.current;
  }, [data]);

  function openGroup(key: string) {
    setGroup(key); setGroupPage(0); setVariablePage(0); choose('');
  }
  function selectVariable(name: string) {
    setVariablePage(0); choose(name);
  }
  const back = (focus || group) && (
    <button onClick={() => focus ? selectVariable('') : openGroup('')}>
      <ArrowLeft size={16} />{focus && group ? '返回来源' : '返回全图'}
    </button>
  );
  if (!data) return <section className="star-graph">
    <div className="star-tools">{back}</div>
    {current?.error ? <p role="alert">{current.error}<button onClick={() => setRetry(n => n + 1)}>重试</button>
      {page > 0 && <button onClick={() => (focus ? setVariablePage : setGroupPage)(0)}>回到第一页</button>}</p>
      : <p role="status">正在读取索引…</p>}
  </section>;

  if (data.groups?.length) {
    const term = query.trim().toLowerCase();
    const matches = data.groups.filter(g => g.title.toLowerCase().includes(term));
    const names = term ? variables.filter(v => v.callCount && v.name.toLowerCase().includes(term)) : [];
    return <section className="relation-directory">
      <header><div><h2>引用来源</h2><span>{data.groups.length} 个来源 · {data.total.toLocaleString()} 条关系</span></div>
        <label><Search size={18} /><input type="search" aria-label="搜索来源或变量" placeholder="搜索地图、公共事件、脚本或变量" value={query}
          onChange={e => { setQuery(e.target.value); setLimit(batch); if (directory.current) directory.current.scrollTop = 0; }} /></label>
      </header>
      <div ref={directory} className="relation-results" onScroll={e => {scroll.current = e.currentTarget.scrollTop;}}>
        {!!names.length && <><h3>跨地图变量 · {names.length}</h3><div className="relation-list">
          {names.slice(0, limit).map(v => <button key={v.name} onClick={() => selectVariable(v.name)}><span>{v.name}</span><small>{v.callCount} 处引用</small></button>)}
        </div></>}
        {!!matches.length && <>{term && <h3>来源 · {matches.length}</h3>}<div className="relation-list">
          {matches.slice(0, limit).map(g => <button key={g.key} onClick={() => openGroup(g.key)}><span>{g.title}</span><small>{g.count} 条关系</small></button>)}
        </div></>}
        {!matches.length && !names.length && <p role="status">没有匹配的来源或变量。</p>}
        {Math.max(names.length, matches.length) > limit && <button className="relation-more" onClick={() => setLimit(n => n + batch)}>显示更多</button>}
      </div>
    </section>;
  }
  const setPage = focus ? setVariablePage : setGroupPage;
  return <RelationMap key={requestKey} projectRoot={projectRoot} focus={focus} choose={selectVariable} jump={jump}
    calls={data.calls ?? []} scope={scope} page={page} controls={<>
      {back}
      {focus && group && <button onClick={() => openGroup('')}>全图</button>}
      <strong title={data.title}>{data.title || '全图'}</strong>
      {data.pages > 1 ? <><button aria-label="上一页" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={18}/></button>
        <span>{data.start + 1}–{data.start + data.calls.length} / {data.total} 条关系</span>
        <button aria-label="下一页" disabled={page + 1 >= data.pages} onClick={() => setPage(page + 1)}><ChevronRight size={18}/></button></> : <span>{data.total} 条关系</span>}
    </>} />;
}

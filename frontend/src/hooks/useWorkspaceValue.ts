import { useEffect, useState } from 'react';

// 浏览偏好不包含草稿。存储不可用时仍允许在当前会话中切换工作区。
const session = new Map<string, string>();
export function readView(key: string): unknown {
  try { return JSON.parse(session.get(key) ?? localStorage.getItem(key) ?? 'null'); }
  catch { return null; }
}
export function writeView(key: string, value: unknown) {
  const encoded = JSON.stringify(value);
  session.set(key, encoded);
  try { localStorage.setItem(key, encoded); } catch { /* 仅限本次会话 */ }
}

// 调用方由工程路径作为 React key，切换工程时重新挂载。
export function useWorkspaceValue<T extends string | boolean | number>(root: string, name: string, fallback: T, options?: readonly T[]) {
  const key = 'star.view.v1:' + JSON.stringify([root, name]);
  const [value, setValue] = useState<T>(() => {
    const stored = readView(key);
    if (typeof stored !== typeof fallback || (options && !options.includes(stored as T))) return fallback;
    if (typeof stored === 'number' && (!Number.isSafeInteger(stored) || stored < 0)) return fallback;
    return stored as T;
  });
  useEffect(() => { writeView(key, value); }, [key, value]);
  return [value, setValue] as const;
}

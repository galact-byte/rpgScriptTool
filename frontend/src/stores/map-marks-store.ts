import { create } from "zustand";

export type MapMarkGroup = {
  id: string;
  name: string;
  mapIds: number[];
};

type PersistedMarks = {
  groups: MapMarkGroup[];
  activeGroupId: string | null;
};

type State = PersistedMarks & {
  projectRoot: string;
  setProjectRoot: (root: string) => void;
  addGroup: (name: string) => void;
  removeGroup: (id: string) => void;
  renameGroup: (id: string, name: string) => void;
  setActiveGroup: (id: string | null) => void;
  toggleMapInGroup: (groupId: string, mapId: number) => void;
  isMarked: (mapId: number) => boolean;
};

const KEY_PREFIX = "rpgScriptTool.mapMarks";

function storageKey(projectRoot: string) {
  return `${KEY_PREFIX}:${projectRoot || "unbound"}`;
}

function load(projectRoot: string): PersistedMarks {
  try {
    const raw = localStorage.getItem(storageKey(projectRoot));
    if (!raw) return { groups: [], activeGroupId: null };
    const j = JSON.parse(raw);
    return {
      groups: Array.isArray(j.groups) ? j.groups : [],
      activeGroupId: j.activeGroupId ?? null,
    };
  } catch {
    return { groups: [], activeGroupId: null };
  }
}

function save(projectRoot: string, groups: MapMarkGroup[], activeGroupId: string | null) {
  try {
    localStorage.setItem(storageKey(projectRoot), JSON.stringify({ groups, activeGroupId }));
  } catch {
    // localStorage 不可用时仅退化为当前会话内状态。
  }
}

const initial = load("");

export const useMapMarksStore = create<State>((set, get) => ({
  projectRoot: "",
  groups: initial.groups,
  activeGroupId: initial.activeGroupId,
  setProjectRoot: (projectRoot) => {
    const next = load(projectRoot);
    set({ projectRoot, groups: next.groups, activeGroupId: next.activeGroupId });
  },
  addGroup: (name) => {
    const g: MapMarkGroup = {
      id: String(Date.now()),
      name: name.trim() || "未命名分组",
      mapIds: [],
    };
    const groups = [...get().groups, g];
    set({ groups, activeGroupId: g.id });
    save(get().projectRoot, groups, g.id);
  },
  removeGroup: (id) => {
    const groups = get().groups.filter((g) => g.id !== id);
    const activeGroupId = get().activeGroupId === id ? null : get().activeGroupId;
    set({ groups, activeGroupId });
    save(get().projectRoot, groups, activeGroupId);
  },
  renameGroup: (id, name) => {
    const groups = get().groups.map((g) =>
      g.id === id ? { ...g, name: name.trim() || g.name } : g
    );
    set({ groups });
    save(get().projectRoot, groups, get().activeGroupId);
  },
  setActiveGroup: (id) => {
    set({ activeGroupId: id });
    save(get().projectRoot, get().groups, id);
  },
  toggleMapInGroup: (groupId, mapId) => {
    const id = Number(mapId);
    if (!Number.isFinite(id) || id <= 0) return;
    const groups = get().groups.map((g) => {
      if (g.id !== groupId) return g;
      const ids = (g.mapIds || []).map(Number);
      const has = ids.includes(id);
      return {
        ...g,
        mapIds: has ? ids.filter((x) => x !== id) : [...ids, id],
      };
    });
    set({ groups });
    save(get().projectRoot, groups, get().activeGroupId);
  },
  isMarked: (mapId) => {
    const id = Number(mapId);
    return get().groups.some((g) => (g.mapIds || []).map(Number).includes(id));
  },
}));

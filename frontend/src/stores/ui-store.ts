import { create } from "zustand";

export type ThemeMode = "light" | "dark";
export type AppView = "dashboard" | "events";

const THEME_KEY = "rpgScriptTool.theme";

function readTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "dark" || v === "light") return v;
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function applyTheme(mode: ThemeMode) {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  root.style.colorScheme = mode;
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    /* ignore */
  }
}

/** Call once before React mounts to avoid flash. */
export function bootstrapTheme() {
  applyTheme(readTheme());
}

type UIState = {
  theme: ThemeMode;
  view: AppView;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  setView: (view: AppView) => void;
};

export const useUIStore = create<UIState>((set, get) => ({
  theme: typeof document !== "undefined" ? (document.documentElement.classList.contains("dark") ? "dark" : readTheme()) : "light",
  view: "dashboard",
  setTheme: (mode) => {
    applyTheme(mode);
    set({ theme: mode });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
    applyTheme(next);
    set({ theme: next });
  },
  setView: (view) => set({ view }),
}));

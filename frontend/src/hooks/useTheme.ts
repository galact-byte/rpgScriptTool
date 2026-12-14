import { useUIStore, type ThemeMode } from "@/stores/ui-store";

export type { ThemeMode };

/** Compatibility hook — theme lives in Zustand `useUIStore`. */
export function useTheme() {
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const toggle = useUIStore((s) => s.toggleTheme);
  return { theme, setTheme, toggle, isDark: theme === "dark" };
}

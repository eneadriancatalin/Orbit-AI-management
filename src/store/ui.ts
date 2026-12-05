import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SessionFilter = "all" | "active" | "waiting" | "completed" | "failed";
export type SettingsSection = "general" | "agents" | "terminal" | "git" | "shortcuts";

export type Route =
  | { kind: "sessions"; filter: SessionFilter }
  | { kind: "project"; projectId: string }
  | { kind: "agent"; agentId: string }
  | { kind: "activity" }
  | { kind: "settings"; section: SettingsSection };

export type ViewMode = "grid" | "list";
export type SortKey = "activity" | "started" | "status" | "title";
export type GroupKey = "none" | "project" | "agent" | "status";
export type Theme = "dark" | "light" | "system";

interface UIState {
  route: Route;
  viewMode: ViewMode;
  sort: SortKey;
  group: GroupKey;
  query: string;
  selectedSessionId: string | null;
  inspectorOpen: boolean;
  sidebarCollapsed: boolean;
  theme: Theme;
  paletteOpen: boolean;
  newSessionOpen: boolean;
  newSessionDefaults: { projectId?: string; agentId?: string };

  navigate: (r: Route) => void;
  setViewMode: (v: ViewMode) => void;
  setSort: (s: SortKey) => void;
  setGroup: (g: GroupKey) => void;
  setQuery: (q: string) => void;
  selectSession: (id: string | null) => void;
  toggleInspector: (open?: boolean) => void;
  toggleSidebar: () => void;
  setTheme: (t: Theme) => void;
  setPaletteOpen: (o: boolean) => void;
  openNewSession: (defaults?: { projectId?: string; agentId?: string }) => void;
  closeNewSession: () => void;
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      route: { kind: "sessions", filter: "all" },
      viewMode: "grid",
      sort: "activity",
      group: "none",
      query: "",
      selectedSessionId: null,
      inspectorOpen: true,
      sidebarCollapsed: false,
      theme: "dark",
      paletteOpen: false,
      newSessionOpen: false,
      newSessionDefaults: {},

      navigate: (route) => set({ route }),
      setViewMode: (viewMode) => set({ viewMode }),
      setSort: (sort) => set({ sort }),
      setGroup: (group) => set({ group }),
      setQuery: (query) => set({ query }),
      selectSession: (selectedSessionId) =>
        set((s) => ({ selectedSessionId, inspectorOpen: selectedSessionId ? true : s.inspectorOpen })),
      toggleInspector: (open) => set((s) => ({ inspectorOpen: open ?? !s.inspectorOpen })),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setTheme: (theme) => set({ theme }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      openNewSession: (defaults = {}) => set({ newSessionOpen: true, newSessionDefaults: defaults }),
      closeNewSession: () => set({ newSessionOpen: false }),
    }),
    {
      name: "orbit.ui",
      // Only durable preferences; transient state (dialogs, query) is not persisted.
      partialize: (s) => ({
        viewMode: s.viewMode,
        sort: s.sort,
        group: s.group,
        inspectorOpen: s.inspectorOpen,
        sidebarCollapsed: s.sidebarCollapsed,
        theme: s.theme,
      }),
    },
  ),
);

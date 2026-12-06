import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SessionFilter = "all" | "active" | "waiting" | "completed" | "failed";
export type SettingsSection = "general" | "agents" | "terminal" | "git" | "phone" | "shortcuts";

export type Route =
  | { kind: "sessions"; filter: SessionFilter }
  | { kind: "project"; projectId: string; /** show the start panel instead of the last tab */ fresh?: boolean }
  | { kind: "group"; groupId: string; fresh?: boolean }
  | { kind: "dashboard" }
  | { kind: "agent"; agentId: string }
  | { kind: "session"; sessionId: string }
  | { kind: "activity" }
  | { kind: "settings"; section: SettingsSection };

export type ViewMode = "grid" | "list";
export type SortKey = "activity" | "started" | "status" | "title";
export type GroupDialogRequest = { groupId?: string; preselect?: string[]; preselectGroups?: string[]; parentId?: string };

export type GroupKey = "none" | "project" | "agent" | "status";
export type Theme = "dark" | "light" | "system";

/** How a project's work area is laid out: one or two side-by-side panes.
 *  A pane holds a session id, or null for the "start an agent" panel. */
export interface PaneLayout {
  panes: (string | null)[];
  focus: number;
}

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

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
  /** Terminal tabs (session ids) open in the session workspace. */
  openTerminals: string[];
  /** Last terminal tab shown per project. */
  lastTab: Record<string, string>;
  layouts: Record<string, PaneLayout>;
  diffSessionId: string | null;
  confirm: ConfirmRequest | null;
  /** Create/edit-group dialog: `groupId` to edit; for a new one, `preselect` project ids,
   *  `preselectGroups` group ids to nest in it and `parentId` the group it goes in. */
  groupDialog: GroupDialogRequest | null;
  collapsedGroups: Record<string, boolean>;
  renameProjectId: string | null;
  /** Image viewer: the image shown and the list it belongs to (for ← →). */
  imageView: { sessionId: string; path: string; list: string[] } | null;
  openGroupDialog: (d: GroupDialogRequest | null) => void;
  toggleGroupCollapsed: (id: string) => void;

  navigate: (r: Route) => void;
  openSession: (id: string) => void;
  closeTerminal: (id: string, projectId?: string) => void;
  setLastTab: (projectId: string, sessionId: string) => void;
  setLayout: (projectId: string, layout: PaneLayout) => void;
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
  openDiff: (sessionId: string | null) => void;
  ask: (req: Omit<ConfirmRequest, "resolve">) => Promise<boolean>;
}

export const useUI = create<UIState>()(
  persist(
    (set, get) => ({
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
      openTerminals: [],
      lastTab: {},
      layouts: {},
      diffSessionId: null,
      confirm: null,
      groupDialog: null,
      renameProjectId: null,
      imageView: null,
      collapsedGroups: {},
      openGroupDialog: (groupDialog) => set({ groupDialog }),
      toggleGroupCollapsed: (id) => set((s) => ({ collapsedGroups: { ...s.collapsedGroups, [id]: !s.collapsedGroups[id] } })),

      navigate: (route) => set({ route }),
      openSession: (id) =>
        set((s) => ({
          route: { kind: "session", sessionId: id },
          selectedSessionId: id,
          openTerminals: s.openTerminals.includes(id) ? s.openTerminals : [...s.openTerminals, id].slice(-40),
        })),
      closeTerminal: (id, projectId) => {
        const s = get();
        const remaining = s.openTerminals.filter((x) => x !== id);
        const onIt = s.route.kind === "session" && s.route.sessionId === id;
        const lastTab = { ...s.lastTab };
        for (const k of Object.keys(lastTab)) if (lastTab[k] === id) delete lastTab[k];
        const layouts: Record<string, PaneLayout> = {};
        for (const [k, l] of Object.entries(s.layouts)) layouts[k] = { ...l, panes: l.panes.map((x) => (x === id ? null : x)) };
        set({
          openTerminals: remaining,
          lastTab,
          layouts,
          route: onIt && projectId ? (projectId.startsWith("group:") ? { kind: "group", groupId: projectId.slice(6) } : { kind: "project", projectId }) : s.route,
        });
      },
      setLayout: (projectId, layout) => set((s) => ({ layouts: { ...s.layouts, [projectId]: layout } })),
      setLastTab: (projectId, sessionId) => set((s) => (s.lastTab[projectId] === sessionId ? s : { lastTab: { ...s.lastTab, [projectId]: sessionId } })),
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
      openDiff: (diffSessionId) => set({ diffSessionId }),
      ask: (req) =>
        new Promise<boolean>((resolve) => {
          set({
            confirm: {
              ...req,
              resolve: (ok) => {
                set({ confirm: null });
                resolve(ok);
              },
            },
          });
        }),
    }),
    {
      name: "orbit.ui",
      // Durable preferences + the last place the user was (restored on launch
      // when Settings → Startup is "Restore last view").
      partialize: (s) => ({
        collapsedGroups: s.collapsedGroups,
        viewMode: s.viewMode,
        sort: s.sort,
        group: s.group,
        inspectorOpen: s.inspectorOpen,
        sidebarCollapsed: s.sidebarCollapsed,
        theme: s.theme,
        route: s.route,
        openTerminals: s.openTerminals,
        lastTab: s.lastTab,
        layouts: s.layouts,
      }),
    },
  ),
);

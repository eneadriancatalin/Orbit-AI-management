import { create } from "zustand";
import { api, runtime } from "@/services/backend";

/** Typed view over the persisted (SQLite) settings with defaults. */
export interface OrbitSettings {
  "general.language": "ro" | "en";
  "general.freeProjectId": string;
  "general.startup": "restore" | "dashboard";
  "general.defaultProjectDir": string;
  "terminal.fontFamily": string;
  "terminal.fontSize": number;
  "terminal.cursorStyle": "block" | "bar" | "underline";
  "terminal.cursorBlink": boolean;
  "terminal.scrollback": number;
  "git.worktreeDir": string;
  "git.branchPrefix": boolean;
  "git.cleanup": "ask" | "never";
  "notify.desktop": boolean;
  "notify.sound": boolean;
  "prompts.saved": SavedPrompt[];
}

/** A prompt the user saved; `scope` is "all", a project id or "group:<id>". */
export interface SavedPrompt {
  id: string;
  text: string;
  scope: string;
}

export const DEFAULT_SETTINGS: OrbitSettings = {
  "general.language": "ro",
  "general.freeProjectId": "",
  "general.startup": "restore",
  "general.defaultProjectDir": "",
  "terminal.fontFamily": "Geist Mono Variable",
  "terminal.fontSize": 13,
  "terminal.cursorStyle": "bar",
  "terminal.cursorBlink": true,
  "terminal.scrollback": 10000,
  "git.worktreeDir": "",
  "git.branchPrefix": true,
  "git.cleanup": "ask",
  "notify.desktop": true,
  "notify.sound": true,
  "prompts.saved": [],
};

interface SettingsState {
  values: OrbitSettings;
  loaded: boolean;
  load: () => Promise<void>;
  set: <K extends keyof OrbitSettings>(key: K, value: OrbitSettings[K]) => Promise<void>;
}

export const useSettings = create<SettingsState>((set) => ({
  values: DEFAULT_SETTINGS,
  loaded: false,
  load: async () => {
    const stored = await api.settings().catch(() => ({}));
    set({ values: { ...DEFAULT_SETTINGS, ...(stored as Partial<OrbitSettings>) }, loaded: true });
  },
  set: async (key, value) => {
    if (runtime.isDesktop) await api.setSetting(key, value);
    set((s) => ({ values: { ...s.values, [key]: value } }));
  },
}));

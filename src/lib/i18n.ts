import { useCallback } from "react";
import { useSettings } from "@/store/settings";
import { RO } from "@/i18n/ro";

/**
 * Tiny i18n: the English text is the key, src/i18n/ro/* holds the Romanian.
 * A missing translation falls back to English. `{name}` placeholders are filled from `vars`.
 */
export type Lang = "ro" | "en";
export type Vars = Record<string, string | number>;

function fill(s: string, vars?: Vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

export function translate(lang: Lang, s: string, vars?: Vars) {
  return fill(lang === "ro" ? (RO[s] ?? s) : s, vars);
}

/** Outside React (toasts, notifications, helpers). */
export function tr(s: string, vars?: Vars) {
  return translate(useSettings.getState().values["general.language"], s, vars);
}

/** In components: re-renders when the language changes. */
export function useT() {
  const lang = useSettings((x) => x.values["general.language"]);
  return useCallback((s: string, vars?: Vars) => translate(lang, s, vars), [lang]);
}

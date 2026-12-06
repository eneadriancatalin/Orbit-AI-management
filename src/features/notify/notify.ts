import { isPermissionGranted, onAction, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { Session } from "@/types/domain";
import { api, runtime } from "@/services/backend";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { tr } from "@/lib/i18n";
import { detailText } from "@/lib/detail";

/** The session the last notification was about, so focusing ORBIT can open it. */
let pending: { sessionId: string; at: number } | null = null;

/** Two soft rising tones (waiting) or one lower tone (finished). Generated, no audio files. */
function chime(kind: "waiting" | "finished") {
  try {
    const ctx = new AudioContext();
    const notes = kind === "waiting" ? [660, 880] : [523];
    notes.forEach((f, i) => {
      const t = ctx.currentTime + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* audio unavailable */
  }
}

async function desktop(title: string, body: string, sessionId: string) {
  if (!runtime.isDesktop) return;
  try {
    let ok = await isPermissionGranted();
    if (!ok) ok = (await requestPermission()) === "granted";
    if (ok) sendNotification({ title, body, extra: { sessionId } });
  } catch {
    /* notifications unavailable */
  }
}

/** Is this session on screen right now (ORBIT focused and its project or group open)? */
function onScreen(s: Session) {
  if (!document.hasFocus()) return false;
  const r = useUI.getState().route;
  if (r.kind === "session") return r.sessionId === s.id;
  if (r.kind === "project") return !s.groupId && r.projectId === s.projectId;
  if (r.kind === "group") return r.groupId === s.groupId;
  return false;
}

/** Called for every session update: tells the user when an agent needs them or ends. */
export function notifyTransition(prev: Session | undefined, next: Session) {
  if (!prev || prev.status === next.status) return;
  const waiting = (prev.status === "running" || prev.status === "idle") && next.status === "waiting";
  // Done with its turn; not right after start, when the agent just sits ready.
  const ready = prev.status === "running" && next.status === "idle" && Date.now() - Date.parse(next.startedAt) > 30_000;
  const finished = (prev.status === "running" || prev.status === "waiting" || prev.status === "idle") && (next.status === "completed" || next.status === "error");
  if (!waiting && !ready && !finished) return;
  if (onScreen(next)) return;

  const { values } = useSettings.getState();
  const ws = useWorkspace.getState();
  const where = next.groupId ? ws.groups.find((g) => g.id === next.groupId)?.name : ws.projects.find((p) => p.id === next.projectId)?.name;
  if (values["notify.sound"]) chime(waiting ? "waiting" : "finished");
  if (!document.hasFocus()) {
    pending = { sessionId: next.id, at: Date.now() };
    const w = where ?? "ORBIT";
    const title = waiting
      ? tr("{where}: the agent is waiting for you", { where: w })
      : ready
        ? tr("{where}: the agent is done, your turn", { where: w })
        : next.status === "error"
          ? tr("{where}: the agent stopped with an error", { where: w })
          : tr("{where}: the agent finished", { where: w });
    const d = detailText(next);
    const body = waiting && d ? `${d} · ${next.title}` : next.title;
    if (values["notify.desktop"]) void desktop(title, body, next.id);
    // On the phone too, when phone notifications are on (Settings → Phone).
    void api.remoteNotify(title, body, next.id).catch(() => {});
  }
}

/** A click on a notification opens its session (the backend brings the window to the front).
 *  As a fallback, ORBIT coming to the front soon after a notification shows that session too. */
export function installFocusHandler() {
  const onFocus = () => {
    if (pending && Date.now() - pending.at < 2 * 60_000) useUI.getState().openSession(pending.sessionId);
    pending = null;
  };
  window.addEventListener("focus", onFocus);
  let unlisten: (() => void) | undefined;
  let gone = false;
  if (runtime.isDesktop) {
    void onAction((e) => {
      const id = e.notification?.extra?.sessionId;
      const sessionId = typeof id === "string" ? id : pending?.sessionId;
      pending = null;
      if (sessionId && useWorkspace.getState().sessions.some((s) => s.id === sessionId)) useUI.getState().openSession(sessionId);
    })
      .then((l) => (gone ? void l.unregister() : (unlisten = () => void l.unregister())))
      .catch(() => {});
  }
  return () => {
    gone = true;
    window.removeEventListener("focus", onFocus);
    unlisten?.();
  };
}

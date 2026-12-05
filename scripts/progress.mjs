#!/usr/bin/env node
// Updates progress.json (read by scripts/progress-dashboard.ps1).
//   node scripts/progress.mjs now "<task>" "<detail>" ["step1|step2|..."]
//   node scripts/progress.mjs step <index> done|active|todo
//   node scripts/progress.mjs task <phase#> <task#> done|active|todo
//   node scripts/progress.mjs phase <phase#> start|finish
//   node scripts/progress.mjs next "a|b|c"
//   node scripts/progress.mjs log "<text>"
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../progress.json", import.meta.url));
const p = JSON.parse(readFileSync(file, "utf8"));
const [cmd, ...a] = process.argv.slice(2);
const stamp = () => new Date().toISOString();
const log = (t) => {
  p.log = [{ at: stamp(), t }, ...(p.log ?? [])].slice(0, 40);
};

switch (cmd) {
  case "now":
    p.now = { task: a[0], detail: a[1] ?? "", since: stamp(), steps: (a[2] ?? "").split("|").filter(Boolean).map((t, i) => ({ t, s: i === 0 ? "active" : "todo" })) };
    log(`Început: ${a[0]}`);
    break;
  case "step": {
    const s = p.now?.steps?.[Number(a[0])];
    if (s) {
      s.s = a[1];
      if (a[1] === "done") {
        const nxt = p.now.steps.find((x) => x.s === "todo");
        if (nxt && !p.now.steps.some((x) => x.s === "active")) nxt.s = "active";
        log(s.t);
      }
    }
    break;
  }
  case "task": {
    const ph = p.phases[Number(a[0]) - 1];
    const t = ph?.tasks?.[Number(a[1]) - 1];
    if (t) {
      t.s = a[2];
      if (a[2] === "done") log(`✓ ${t.t}`);
      if (!ph.startedAt && a[2] !== "todo") ph.startedAt = stamp();
      if (ph.tasks.every((x) => x.s === "done") && !ph.finishedAt) {
        ph.finishedAt = stamp();
        log(`Etapă terminată: ${ph.name}`);
      }
    }
    break;
  }
  case "phase": {
    const ph = p.phases[Number(a[0]) - 1];
    if (a[1] === "start") ph.startedAt = ph.startedAt ?? stamp();
    if (a[1] === "finish") ph.finishedAt = stamp();
    break;
  }
  case "next":
    p.next = a[0].split("|").filter(Boolean);
    break;
  case "log":
    log(a[0]);
    break;
  default:
    console.error("unknown command");
    process.exit(1);
}
p.updatedAt = stamp();
writeFileSync(file, JSON.stringify(p, null, 2) + "\n");

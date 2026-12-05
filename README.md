# ORBIT

**One workspace. Every agent. Total control.**

ORBIT is a simple, local-first desktop app for running AI coding agents (Claude Code, Codex CLI, Gemini CLI, OpenCode, custom CLIs) across several projects. Pick a project on the left, start an agent with one click, and switch between projects without losing running terminals.

Built with Tauri 2 (Rust), React, TypeScript, Vite, Tailwind CSS v4 and Zustand, styled with the Vercel Geist design language.

## Using it

- **Projects** live in the left sidebar. Add one with **+**, or right-click a folder in Explorer → **Open in ORBIT** (enable it in Settings → General).
- A coloured dot shows when an agent is **working** (green) or **waiting for you** (amber).
- Website projects show their **favicon** (Next.js `app/icon.*`, `public/favicon.*`, `static/`, …).
- **Start** an agent from the project panel, optionally with a task. Each agent gets a terminal tab.
- When an agent ends, **Resume conversation** picks up the exact conversation (Claude Code) or continues the latest one.
- **Changes** shows the Git diff of the project. ORBIT never commits, merges or deletes anything without asking.

| Shortcut | Action |
| --- | --- |
| Ctrl+1…9 | Switch project |
| Ctrl+N | New agent in the current project |
| Ctrl+K | Go to a project / run a command |
| Ctrl+F | Search in the terminal |
| Ctrl+, | Settings |

## Requirements (Windows)

- Node.js 20+
- Rust (stable, MSVC toolchain): `winget install Rustlang.Rustup`
- Visual Studio 2022 Build Tools with the C++ workload
- WebView2 runtime (preinstalled on Windows 11)

## Develop

```bash
npm install
npm run desktop          # = tauri dev: Vite (HMR) + the native ORBIT window
```

- Frontend changes hot-reload into the open window; changes under `src-tauri/` rebuild and restart the app.
- `npm run dev` runs the frontend alone in a browser (read-only preview data, no backend).
- Release installers (`.msi` and NSIS `.exe`): `npm run tauri build` → `src-tauri/target/release/bundle/`.

## Layout

```
src/
  features/project/      Project view: agent tabs, start panel, favicon
  features/terminal/     xterm.js terminals (one per session, kept alive across navigation)
  features/git/          Diff viewer
  features/settings/     Settings
  features/command/      Ctrl+K palette
  components/layout/     Sidebar
  store/                 Zustand stores: ui, workspace (backend data), settings
  services/backend.ts    The only boundary between UI and backend (typed Tauri invoke)
src-tauri/src/
  commands.rs            The whole API the webview can call (no generic shell/exec)
  agents.rs              Agent adapters, detection, executable validation
  process.rs             PTY process manager, output streaming, status detection
  git.rs                 Git status, diffs, worktrees (native git CLI)
  db.rs                  SQLite schema, migrations, queries
  shell.rs               Explorer "Open in ORBIT" integration (per-user, opt-in)
```

## Security notes

- The webview has no shell, filesystem or process plugins; every operation is a validated Rust command.
- Agents run directly as programs in a PTY, never through a shell with interpolated text. Custom agent executables must be absolute paths to `.exe/.cmd/.bat/.com` files.
- Environment variables belonging to a parent agent session (e.g. when ORBIT is started from a Claude Code terminal) are not passed on to agents.
- Destructive Git operations (removing a worktree, especially one with uncommitted changes) always ask first; ORBIT never merges or overwrites.

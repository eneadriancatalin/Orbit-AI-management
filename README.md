# ORBIT

**One workspace. Every agent. Total control.**

ORBIT is a local-first desktop command center for AI coding agents (Claude Code, Codex CLI, Gemini CLI, OpenCode, custom CLIs). It is built with Tauri 2 (Rust), React, TypeScript, Vite, Tailwind CSS v4 and Zustand, and styled with the Vercel Geist design language.

## Requirements (Windows)

- Node.js 20+
- Rust (stable, MSVC toolchain): `winget install Rustlang.Rustup`
- Visual Studio 2022 Build Tools with the C++ workload
- WebView2 runtime (preinstalled on Windows 11)

## Run

```bash
npm install
npm run desktop          # = tauri dev: Vite (HMR) + the native ORBIT window
```

- Frontend changes hot-reload into the open window.
- Changes under `src-tauri/` rebuild and restart the app automatically.
- `npm run dev` runs the frontend alone in a browser at http://localhost:1420. The desktop runtime badge then reads "Browser".

Build a release installer: `npm run tauri build`.

## Layout

```
src/
  styles/globals.css     Geist design tokens (colour scales, type scale, radii, elevation)
  types/domain.ts        Domain model; mirrors the SQLite schema
  services/backend.ts    The only boundary between UI and backend (mocks now, Tauri invoke later)
  mocks/fixtures.ts      Isolated Phase 1 sample data, shown with a "Preview data" badge
  store/                 Zustand stores: ui (route, view prefs), workspace (data)
  components/ui/         Primitives: Button, Badge, Input, Menu, Dialog, Tooltip, Segmented…
  components/layout/     Sidebar, Topbar, Inspector
  components/brand/      ORBIT mark, agent glyphs
  features/              sessions, settings, activity, command palette
src-tauri/               Rust backend (Tauri 2). No shell/fs plugins are exposed to the webview.
```

## Roadmap

1. Design system and application shell (done)
2. SQLite, migrations, project registration, Git detection, persistent settings
3. Agent adapters: detection, versions, capabilities
4. Process manager, PTY terminals (xterm.js), session lifecycle and persistence
5. Worktrees, diff viewer, live activity, search, shortcuts
6. Polish, security review, packaging

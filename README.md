<p align="center">
  <img src="docs/banner.png" alt="ORBIT: One workspace. Every agent. Total control." width="100%">
</p>

<p align="center">
  <a href="https://github.com/eneadriancatalin/Orbit-AI-management/releases/latest"><img alt="Download for Windows" src="https://img.shields.io/badge/Download-Windows-0070f3?style=for-the-badge&logo=windows&logoColor=white"></a>
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8db?style=for-the-badge&logo=tauri&logoColor=white">
  <img alt="Local-first" src="https://img.shields.io/badge/local--first-no%20cloud-111?style=for-the-badge">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-green?style=for-the-badge"></a>
</p>

**ORBIT** is a small, fast desktop app for working with AI coding agents (Claude Code, Codex CLI, Gemini CLI, OpenCode or any CLI you add) across all your projects. Pick a project on the left, tell the agent what to do, and jump between projects without losing a single running terminal.

No dashboards, no accounts, no cloud. ORBIT runs the agents you already have, with the logins you already use.

<p align="center">
  <img src="docs/screenshot-group.png" alt="A group of three sites with a group agent and a second pane side by side" width="100%">
</p>

## Why ORBIT

- **Project-first.** Every project gets its own tabs, its own layout and its own history. `Ctrl+1…9` switches between them instantly.
- **Groups of projects.** Put related projects in a group (e.g. all your satellite sites) and give one agent a task across all of them: *“check that all these sites have the same structure”*, *“apply the same fix everywhere”*.
- **Side by side.** Split the view to watch two agents at once. The split is remembered per project, so every project opens the way you left it.
- **Knows when you're needed.** A green dot means an agent is working, amber means it is waiting for you. You see it in the sidebar without opening anything.
- **Resume anything.** When an agent ends, **Resume conversation** brings back the exact conversation (Claude Code), or continues the latest one.
- **Your sites look like your sites.** Website projects show their favicon in the sidebar.
- **Open from Explorer.** Right-click any folder → **Open in ORBIT**.
- **Dashboard.** Hours your agents worked (per day and per project), and what is working, waiting for you or finished.
- **Tells you when you're needed.** A Windows notification and a short sound when an agent waits for you or finishes while you're elsewhere.
- **Continue from VS Code.** Pick up conversations you started in VS Code or a terminal, from Claude's own list.
- **Saved prompts, commit, VS Code, website.** Save prompts you reuse, commit an agent's changes after review (never pushed), open the project in VS Code or its site in the browser.
- **Updates itself.** When a new version is out, an **Update** button appears in the sidebar: one click, it installs and restarts.

## Install

1. Download **`ORBIT_x.y.z_x64-setup.exe`** from the [latest release](https://github.com/eneadriancatalin/Orbit-AI-management/releases/latest) and run it.
2. Windows may say *“Windows protected your PC”* (the installer is not code-signed yet): click **More info → Run anyway**.
3. Make sure at least one agent CLI is installed and logged in, e.g. Claude Code:
   ```bash
   npm install -g @anthropic-ai/claude-code
   claude            # log in once
   ```

ORBIT starts agents exactly like your terminal would, so usage counts against **your own** plan or account, the same as in VS Code or a terminal.

## Using it

| | |
| --- | --- |
| **Add a project** | **+** in the sidebar, or right-click a folder in Explorer → *Open in ORBIT* (turn it on in Settings → General) |
| **Start an agent** | Open a project, type the task, press **Enter** (Shift+Enter for a new line) |
| **Same task everywhere** | In a group, choose *One agent per project*: each project gets its own agent with the same task |
| **Make a group** | **+** → *New group…*, or right-click a project → *New group with this project…* |
| **Group agent** | Click the group, type the task. The agent starts in the first project and can read and change all the others |
| **Two agents side by side** | The split button in the top bar |
| **See what changed** | **Changes** shows the Git diff. ORBIT never commits, merges or deletes on its own |

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+1…9` | Switch project |
| `Ctrl+N` | New agent in the current project or group |
| `Ctrl+Tab` | Next agent tab (`Ctrl+Shift+Tab`: previous) |
| `Ctrl+K` | Go to a project / run a command |
| `Ctrl+F` | Search in the terminal |
| `Ctrl+,` | Settings |

## Privacy and safety

- **Everything stays on your machine.** Projects, sessions and terminal history live in a local SQLite database (`%APPDATA%\dev.orbit.desktop`). Nothing is sent anywhere by ORBIT.
- **No hidden shell.** The UI cannot run commands. Every action is a fixed, validated function in the Rust backend, and agents are started as programs (never through a shell with pasted text).
- **Agents ask, ORBIT doesn't override.** Trust and permission prompts from the agents (e.g. Claude asking before it works in a new folder) are shown to you as they are.
- **Nothing destructive without asking.** Stopping an agent, removing a project or deleting a worktree always asks first. Your files are never touched by ORBIT itself.
- **Signed updates.** Every update is signed; the app refuses any installer that isn't.

## For developers

<details>
<summary><b>Build from source</b></summary>

Requirements (Windows): Node.js 20+, Rust stable (MSVC, `winget install Rustlang.Rustup`), Visual Studio 2022 Build Tools with the C++ workload, WebView2 (preinstalled on Windows 11).

```bash
npm install
npm run desktop     # dev app with hot reload ("ORBIT (dev)", separate data from the installed app)
npm run dev         # UI only, in a browser, with demo data
```

</details>

<details>
<summary><b>Publish a new version</b></summary>

```bash
npm run release 0.2.0
```

This sets the version everywhere, commits, tags `v0.2.0` and pushes. GitHub Actions then builds the Windows installer, signs the update and publishes the release. Installed copies show the **Update** button within a few hours (or at their next start).

The workflow needs one repository secret, `TAURI_SIGNING_PRIVATE_KEY`: the contents of the private key whose public half is in `src-tauri/tauri.conf.json`. Keep that key safe: without it, existing installs can't receive updates.

</details>

<details>
<summary><b>Project layout</b></summary>

```
src/
  features/project/      Project and group views, start panel, split panes, favicon, groups dialog
  features/terminal/     xterm.js terminals (kept alive across navigation)
  features/update/       Update button
  features/git/          Diff viewer
  features/settings/     Settings
  features/command/      Ctrl+K palette
  components/layout/     Sidebar
  store/                 Zustand stores: ui, workspace, settings
  services/backend.ts    The only bridge between the UI and the backend
src-tauri/src/
  commands.rs            Everything the UI can ask for (no generic shell/exec)
  agents.rs              Agent adapters, detection, executable checks
  process.rs             PTY processes, output streaming, waiting/working detection
  git.rs                 Git status, diffs, worktrees
  db.rs                  SQLite schema and migrations
  shell.rs               Explorer "Open in ORBIT"
  updater.rs             Signed in-app updates
```

</details>

Built with [Tauri 2](https://tauri.app), Rust, React, TypeScript, Tailwind CSS and Zustand, in the style of Vercel's Geist design system.

## License

[MIT](LICENSE) © 2026 Ene Adrian Catalin

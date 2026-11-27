# Agents Director

A local-first desktop editor for agent instructions. The library includes blueprints, reusable snippets, Markdown storage, a SQLite index, and a Codex protocol probe.

## Run the desktop app

Install Node.js 22.12+ and current stable Rust. Install the Tauri desktop prerequisites for the host platform. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)

```sh
npm ci
npm run desktop
```

Open **Project instructions**, edit the Markdown, and select **Save changes**. Use **New blueprint** to start with an empty document or copy an existing blueprint. **Open library folder** reveals the Markdown files under the platform application-data directory. The adjacent SQLite index stores item names. Installation requires network access to download dependencies. Editing and saving work offline.

## Development

| Location | Responsibility |
| --- | --- |
| `ui/` | React, TypeScript, CodeMirror, and the typed Tauri command client |
| `src-tauri/` | Desktop entry point, native commands, library persistence, and database migrations |
| `templates/` | Bundled Markdown used when initializing a new library |
| `crates/codex-runner/` | Codex app-server initialization over stdio |

`npm run dev` serves a read-only browser preview. `npm run build` checks TypeScript and builds local UI assets. `npm run desktop:build` packages the desktop application. Rust verification commands are in [AGENTS.md](AGENTS.md).

With Codex installed, run `cargo run -p codex-runner --example probe -- codex` to verify the app-server handshake. The probe exits after initialization. Live-file management, imports, blueprint export, and comparison sessions are planned increments.

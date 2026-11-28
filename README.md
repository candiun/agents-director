# Agents Director

**A local-first workbench for the instructions you give coding agents.**

Edit `AGENTS.md` and other Markdown files, build a reusable library, and bring useful instructions together in one place. Agents Director runs on macOS, Linux, and Windows. AI assistance is optional.

![Agents Director editing a Markdown blueprint](media/editor.png)

## Make instructions easier to work with

- **Edit real files.** Open Markdown from disk, work in tabs, and save changes back to the original location. External changes and unsaved drafts are handled explicitly.
- **Build your library.** Keep complete instructions as blueprints and reusable passages as snippets. Fork items to make independent copies and export Markdown to a project.
- **Compose from references.** Open a document alongside your draft, select a passage, and choose exactly where it belongs. Collect passages temporarily or save them as snippets for later.
- **Discover ideas.** Browse the SkillMD catalog and preview GitHub Markdown documents without executing repository code.
- **Understand the document.** Inspect a Markdown outline and locally calculated statistics, including estimated tokens and token distribution by section.
- **Review AI suggestions.** Configure an optional provider, propose edits or merge reference content, and review selected changes before applying them. The editor remains in control of the file.

### Compose with a reference

Keep a source open alongside your document while deciding which instructions to use.

![A blueprint beside custom reference text](media/composition.png)

### Inspect your instructions

See estimated tokens, document statistics, and section distribution without sending content to a service.

![Document statistics and estimated tokens](media/statistics.png)

Editing, library management, and export work offline. GitHub, marketplace discovery, and remote AI providers require network access. Local models can be used with an OpenAI-compatible endpoint such as LM Studio. API keys are stored in platform credential storage.

## Get started

Requirements: Node.js 22.12 or newer, stable Rust, and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```sh
npm ci
npm run desktop
```

Open a local file with **Cmd+O** on macOS or **Ctrl+O** on Windows and Linux. Create a blueprint or snippet with **Cmd+N** or **Ctrl+N**. Use the reference pane to browse sources beside an editable document, and export a blueprint when it is ready to use.

Provider configuration is available in the application settings. No provider is required for local editing or composition. Remote inference sends the attached content to the selected provider when a request is submitted.

## Development

Agents Director uses React and TypeScript for the interface, CodeMirror for Markdown editing, and Tauri 2 with Rust for desktop integration. Library Markdown is stored in the platform application-data directory, alongside a SQLite index and metadata.

| Path | Responsibility |
| --- | --- |
| `ui/` | Interface, editor, composition, discovery, and AI workflows |
| `src-tauri/` | Native commands, persistence, source access, and AI providers |
| `templates/` | Bundled starter instructions and AI system prompt |
| `crates/codex-runner/` | Codex app-server protocol integration |

```sh
npm run dev             # Read-only browser preview
npm run build           # Type-check and build the frontend
npm run lint            # Frontend lint
npm run format:check    # Frontend formatting
npm run format:rust     # Format Rust
npm run lint:rust       # Rust Clippy
npm run desktop:build   # Package the desktop application
```

See [UI architecture](ui/ARCHITECTURE.md) for frontend boundaries and [PLAN.md](PLAN.md) for remaining work.

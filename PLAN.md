# Agents Director plan

## Foundation

- [x] Create a Tauri 2, Rust, React, TypeScript, and CodeMirror project with local assets and dependency lockfiles.
- [x] Store template Markdown and its SQLite index in the platform application-data directory.
- [x] Create, edit, rename, and copy templates. Preserve editable drafts and recover interrupted creation.
- [x] Restrict Tauri commands to the main window and move blocking library work off the UI thread.
- [x] Detect external changes to an open template and preserve dirty drafts.
- [x] Show changes to an open template against the saved base when its disk content conflicts with a draft.
- [x] Allow double-click rename from the template sidebar and active title.
- [x] Add an isolated Codex app-server initialization probe.
- [ ] Verify and harden file replacement against external changes between the comparison and replacement.
  - [x] Serialize saves within the app and detect common file substitution and metadata changes before replacement.
  - [ ] Address the remaining race with non-cooperating external writers across supported filesystems.
- [ ] Validate packaged applications and native permissions on macOS, Linux, and Windows.

## Files and library

- [x] Open an existing AGENTS.md with the file picker and save to its original location. Provide Command+O and a macOS File menu action.
- [x] Persist recent file paths and show them in the Files sidebar and macOS Recently opened menu.
- [x] Open blueprints, snippets, live files, and marketplace skills in tabs.
- [x] Preserve live-file drafts, show conflict diffs, and offer saving a copy to a new path for missing or read-only files.
- [ ] Verify live-file recovery and conflict handling in the desktop app on supported platforms, including concurrent external edits.
  - [x] Verify macOS keyboard save, draft recovery after restart, and conflict cancellation with an externally changed file.
- [x] Add snippets and blueprints with independent Markdown content in the application-data directory.
- [x] Provide right-click Fork and a visible Fork action for templates. Each fork is independent.
- [x] Create, rename, fork, and delete snippets and blueprints. Provide right-click Fork and an accessible equivalent for each.
- [x] Delete templates with confirmation.
- [x] Use native confirmations for deleting items and discarding conflicting drafts.
- [x] Expose the library directory through the desktop app.

## Sources and composition

- [x] Implement preview of root AGENTS.md from public GitHub repositories at a selected branch, tag, or revision, pinned to a commit.
- [x] Browse and search the public SkillMD marketplace and preview SKILL.md as text.
- [ ] Import a document as a blueprint, save a selected passage as a snippet, or insert it into a blueprint. Persist source URL, path, and revision.
- [x] Start blueprints empty or from an existing blueprint, edit freely, and preview the exact Markdown output. Copy and paste passages from snippets as needed.
- [ ] Export to a chosen destination with a reviewed diff and confirmation before replacement. Track the last destination and exported revision and show changes on both sides before subsequent exports.

## UI redesign and editor improvements

- [x] Add the navigation rail, contextual resizable sidebar, compact document toolbar, tabs, and shared document context actions.
- [x] Add local GitHub document opening, read-only remote tabs, and export with destination review and explicit overwrite confirmation.
- [x] Add the Discover screen with incremental marketplace loading and retry states.
- [x] Add local o200k_base token estimates, Markdown statistics, section distribution, outline, and a resizable persistent inspector.
- [x] Add document creation, copy actions, source and rendered views, keyboard shortcuts, and empty states.
- [x] Fix the macOS recent-files submenu lookup and include the configured application icon in the packaged bundle.
- [ ] Verify all desktop interactions, remote source resolution, conflict handling, and layout persistence on macOS, Linux, and Windows.
- [ ] Persist remote source metadata on imported or forked library items.
- [ ] Harden saves and exports against a concurrent external change between the final check and replacement.

## Agent comparisons

- [x] Add the Instruction Playground for comparing independent instruction copies with the same task and shared reference snapshots. Support multiple passes and response analysis within a session.
- [x] Introduce the Playground on first visit and provide an action to reopen the four-page introduction.
- [ ] Verify Playground onboarding, keyboard navigation, dismissal persistence, and light and dark layouts in the desktop app.
- [ ] Verify Playground reference imports, independent requests, pass history, and instruction restoration on supported platforms.
- The Playground compares text responses. The isolated workspace and agent-action comparisons below remain future work.
- [ ] Integrate a packaged Codex app-server, sign-in, model selection, and local provider support. Indicate network requirements.
- [ ] Freeze candidate content, prompt, workspace, runner settings, and permissions. Support enabled versus disabled and two-revision comparisons.
- [ ] Snapshot one workspace baseline into two equivalent isolated copies. Preserve instruction hierarchy and candidate relative path. Keep the original workspace untouched and verify sandbox boundaries on each platform.
- [ ] Show remote runner disclosure, workspace manifest, instructions, and permissions before starting.
- [ ] Display filesystem instruction discovery, token counts, and runner-confirmed loaded paths.
- [ ] Stream side-by-side responses, actions, file changes, errors, and partial results. Support cancellation.
- [ ] Save reusable prompts and expected behaviors. Assess observable command, tool, file, response, and confirmation expectations with evidence. Persist history and revisions.

## Document composition

- [x] Add a resizable, read-only reference pane with a source browser and preserve the destination editor while browsing.
- [x] Extract original Markdown blocks and sections, or select exact passages in source view.
- [x] Add visual insertion points, cancellation, a placement preview, and a single undoable editor transaction.
- [x] Save extracted Markdown as an independent snippet with source metadata.
- [ ] Verify the complete composition flow, including immediate undo, local files, remote sources, and recovery across supported platforms.
  - [x] Verify macOS insertion and undo in a local file, GitHub reference loading, and snippet/source persistence across restart.
- [ ] Improve rendered-text selection mapping and reference navigation where source ranges can be mapped safely.

## AI-assisted editing

- [x] Add ChatGPT plan sign-in, protected session storage, account-specific model discovery, and streamed Responses API requests.
- [ ] Verify ChatGPT sign-in, renewal, sign-out, model discovery, usage-limit handling, and document review with an eligible account.
- [ ] Support switching among multiple saved ChatGPT account registrations.
- [x] Add OpenAI-compatible provider configuration, system credential storage, model discovery, streaming, cancellation, and endpoint validation.
- [x] Add persistent prompt overrides, request previews, local prompt resolution, and explicit remote-provider disclosure.
- [x] Add document and selection transformations, reference merge, custom-text references, and temporary clippings.
- [x] Add local change review, selective acceptance, stale-document checks, and undoable editor application.
- [ ] Verify provider connections, streaming, cancellation, credential storage, proposal review, undo, and settings on macOS, Linux, and Windows.
- [ ] Preserve in-progress generation while switching documents; currently it is cancelled when the document editor closes.
- [ ] Add schema-constrained output where supported, plus a validated fallback for models that cannot stream or return structured JSON.
- [ ] Improve selective-change grouping and Markdown validation for complex dependent edits.
- [ ] Add drag-and-drop clippings and improve selection actions and source-context inspection.

## Open-source readiness

- [x] Add the MIT project license, contribution guide, pull request template, README feature overview, and Linux CI workflow.
- [x] Generate a third-party license inventory from the lockfiles and expose it offline in About.
- [ ] Audit shipped dependencies, native components, fonts, and other assets for each distribution target. Verify upstream license texts and copyright notices, including packages whose archives omit them.
- [ ] Review license compatibility and distribution obligations, update the notices, and verify their inclusion in packaged macOS, Linux, and Windows applications. See [the license audit](docs/third-party-license-audit.md).
- [ ] Verify the Linux CI workflow on GitHub and extend platform coverage as needed.
- [x] Publish a security policy and code of conduct with a private reporting contact.
- [ ] Enable GitHub private vulnerability reporting when the repository is public.

## Acceptance

- [ ] Import a heading from a remote SKILL.md, save it as a snippet, copy it into a blueprint, and review an overwrite diff before export.
- [ ] Reopen the app and verify library content, recent files, source metadata, and test cases.
- [ ] Open and edit the exported file at its destination and verify recent files.
- [ ] Compare enabled and disabled runs in equivalent isolated workspaces, inspect results, and verify the original remains unchanged.
- [ ] Edit an instruction, compare both revisions, and rerun the saved test case.

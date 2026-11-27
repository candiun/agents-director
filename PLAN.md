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
- [ ] Validate packaged applications and native permissions on macOS, Linux, and Windows.

## Files and library

- [x] Open an existing AGENTS.md with the file picker and save to its original location. Provide Command+O and a macOS File menu action.
- [x] Persist recent file paths and show them in the Files sidebar and macOS Recently opened menu.
- [x] Open blueprints, snippets, live files, and marketplace skills in tabs.
- [x] Preserve live-file drafts, show conflict diffs, and offer saving a copy to a new path for missing or read-only files.
- [ ] Verify live-file recovery and conflict handling in the desktop app on supported platforms, including concurrent external edits.
- [x] Add snippets and blueprints with independent Markdown content in the application-data directory.
- [x] Provide right-click Fork and a visible Fork action for templates. Each fork is independent.
- [x] Create, rename, fork, and delete snippets and blueprints. Provide right-click Fork and an accessible equivalent for each.
- [x] Delete templates with confirmation.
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

- [ ] Integrate a packaged Codex app-server, sign-in, model selection, and local provider support. Indicate network requirements.
- [ ] Freeze candidate content, prompt, workspace, runner settings, and permissions. Support enabled versus disabled and two-revision comparisons.
- [ ] Snapshot one workspace baseline into two equivalent isolated copies. Preserve instruction hierarchy and candidate relative path. Keep the original workspace untouched and verify sandbox boundaries on each platform.
- [ ] Show remote runner disclosure, workspace manifest, instructions, and permissions before starting.
- [ ] Display filesystem instruction discovery, token counts, and runner-confirmed loaded paths.
- [ ] Stream side-by-side responses, actions, file changes, errors, and partial results. Support cancellation.
- [ ] Save reusable prompts and expected behaviors. Assess observable command, tool, file, response, and confirmation expectations with evidence. Persist history and revisions.

## Acceptance

- [ ] Import a heading from a remote SKILL.md, save it as a snippet, copy it into a blueprint, and review an overwrite diff before export.
- [ ] Reopen the app and verify library content, recent files, source metadata, and test cases.
- [ ] Open and edit the exported file at its destination and verify recent files.
- [ ] Compare enabled and disabled runs in equivalent isolated workspaces, inspect results, and verify the original remains unchanged.
- [ ] Edit an instruction, compare both revisions, and rerun the saved test case.

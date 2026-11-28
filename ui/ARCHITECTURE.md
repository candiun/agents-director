# Frontend architecture

`App.tsx` composes navigation, tabs, document views, and the reference pane. It owns the active destination and shared composition state. Native menu events enter at the Tauri boundary; some existing window events still coordinate editor commands and settings.

- `documents/` owns document session state, live-file draft recovery, reconciliation, and tab decisions. Library data is saved through the typed commands in `library.ts`; live-file polling and native file selection live in `useLiveFileSession`.
- `editor/` owns the CodeMirror instance, selection, undo history, snapshot-checked proposal application, document analysis, and inspector. Keep CodeMirror transactions inside the editor boundary.
- `composition/` owns reference document types, source-range extraction, clipping presentation, and registered insertion targets. The reference pane sends selected content to the shell through callbacks. The destination editor decides whether an insertion is still valid and applies it as one transaction.
- `discovery/` owns marketplace types and each browser instance's search, pagination, and loading state. Marketplace commands are exposed through `library.ts`.
- `ai/` owns provider and prompt settings, request lifecycle, response validation, change grouping, and review. Review actions return through typed callbacks; accepted document changes are applied through the editor's snapshot check. `templates/ai-system-prompt.txt` is shared by the backend and request preview.
- `editor/documentAnalysis.worker.ts` performs Markdown statistics and token counting away from the UI thread.
- `shared/` contains presentation components used by multiple features.

Place new document rules with the document session or pure reconciliation logic, reference extraction with composition, and provider-independent AI behavior with the AI workflow. Put Tauri commands behind typed platform functions rather than introducing direct invocation into presentation components. Keep feature data types independent of presentation components.

The migration from internal window events is incremental. Preserve existing native menu, keyboard, and lifecycle behavior when replacing an event with a callback; do not introduce another global event channel for new React interactions.

Feature styles live alongside their components. `main.tsx` imports the global stylesheet first and feature styles afterward in cascade order; preserve that order when moving rules. Use Tailwind utilities for component layout where existing global selectors do not override them, and keep CodeMirror and other specialized styles in feature CSS.

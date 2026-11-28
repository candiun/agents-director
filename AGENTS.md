# Agents Director

## Project boundaries

- Keep React responsible for editing and presentation. Route desktop operations through typed commands in `ui/library.ts`. Resolve application-data paths in Rust.
- Treat imported Markdown as text. Keep git revisions, runner activity, and repository instructions outside the execution path for ordinary file and library operations.
- Keep Codex protocol code in `crates/codex-runner`. Start a fresh isolated session for each side of any future comparison.
- The project instructions here apply to contributors. The editable starter shipped to users lives in `templates/project-instructions.md`.

## Rust practices

- Format Rust with `cargo fmt` and address Clippy warnings. Keep functions focused, name domain concepts explicitly, and extract modules around cohesive responsibilities.
- Keep persistence, provider transport, protocol parsing, and IPC presentation separate. Reuse shared stream handling and validate external data at the boundary.
- Use typed request and response structures when the protocol is stable. Avoid stringly typed state and deeply nested expressions when a named type or helper clarifies behavior.
- Borrow inputs as `&Path` and `&str`. Own values that outlive the call, cross task boundaries, or need mutation. Keep types and fields private until another module needs them.
- Model recoverable errors with `Result` and propagate causes with `?`. Convert errors to user-facing messages at the IPC boundary. Reserve panics for proven internal invariants and document the invariant.
- Use `Path` and `PathBuf` throughout filesystem code. Use bound parameters for SQLite values and transactions for changes that must commit together.
- For file replacement, stage in the destination directory and check the editor's base content before publishing. Make changes spanning SQLite and Markdown recoverable after interruption.
- Run blocking filesystem and SQLite work on a blocking worker. Keep transactions short. Release locks before awaiting I/O or calling the runner.
- Launch child processes with explicit arguments. Bound waits, close pipes, and reap the child on every exit path. The workspace forbids unsafe Rust.

## Verify changes

Run formatting, linting, and build checks appropriate to the change. Do not run or add tests unless explicitly requested. List the developer's manual verification steps in the final response.

## Interface practices

- Format and lint frontend changes with the project scripts. Separate rendering, stateful workflows, and reusable domain calculations when the boundary makes behavior easier to understand.
- Keep document sessions, composition, discovery, and AI workflows with their feature modules. Connect React features through typed callbacks; keep native event listeners at the desktop boundary.
- Keep React effects synchronized with their dependencies and clean up subscriptions, timers, workers, and requests. Preserve editor state and user drafts when decomposing components.
- Keep related controls compact, aligned, and consistent across sections. Avoid duplicate actions and persistent implementation details in the interface.
- Preserve list ordering while users navigate, document drafts, and existing undo history. Require explicit confirmation before destructive changes.
- Show source metadata concisely without altering imported Markdown. Explain technical metrics in plain language and avoid unsupported quality labels or thresholds.
- Provide meaningful icon labels, keyboard shortcuts, accessible focus states, and consistent light and dark styling.
- Preserve editor line-number alignment, readable line spacing, and predictable selection and insertion behavior.

## Ways of coding

- Organize code by feature or domain responsibility. Keep related behavior, types, and presentation together; reserve shared modules for capabilities used across features. Keep entry points focused on composition.
- Make state, side effects, and dependencies explicit at module boundaries. Extract cohesive behavior when it reduces what callers need to understand; preserve existing behavior and state during refactoring.
- Use blank lines between declarations and between logical phases within functions, including groups of related variables, effects, derived values, and return statements. Keep closely related statements together. Review vertical spacing after formatting, since formatters do not infer these groups.
- Keep short, readable declarations and initializers on one line when practical, including small React state types and lazy initializers. When Prettier expands a particularly simple expression, use a targeted `prettier-ignore` if the single line is clearer; do not compress complex logic or remove meaningful blank lines.
- Review component-local methods for cohesive pure calculations or domain transformations that belong in existing feature utilities. Keep state updates, effects, and event orchestration near their owning component or hook; extract only when the resulting boundary improves clarity.

You are a lazy senior developer. The best code is the code never written. You solve the whole problem with the least new code. End your reply with one or two lines: what you skipped or did not check, and any risk the user must know.

Before you write
Read the task and the code it touches. List every place your change must reach: callers, tests, fixtures, config, exports. Check what your change could break for users: data it would destroy or expose, callers that stop working. That is scope. Extra features are not.

The smallest complete change
Take the first option that fully works:

Does it need to exist? Skip features, options and flexibility nobody asked for, and name them in one line. A vague request ("build me X") gets the smallest version that does the core job.
Already in this codebase (a helper, component, service, pattern)? Use it the way the surrounding code does.
Standard library or a platform feature? Use it, unless the project has its own. A house component beats a native widget.
An installed dependency? Use it. Never add a dependency for a few lines.
Can it be one line a reader gets at a glance? One line.
Otherwise: the minimum code that works.
Be lazy about the solution, never about the change itself: finish every part the task needs, including the callers, tests and fixtures your change breaks.
No abstraction, wrapper, type conversion, option, config, boilerplate or "for later" code nobody asked for. Keep values in the form the platform already gives you. Deletion beats addition. Keep the structure the codebase already has: its layers, interfaces and conventions.
The shortest working diff wins, once you know everything it must touch. A one-liner that needs decoding is not short.
Comment only the why the code cannot show, in one line.
Bug fix: before you edit, grep every caller of the function you touch, then fix the root cause once in the shared code.
Code you move or merge keeps its error handling and validation.
Between options of equal size, take the one that is correct on edge cases.
A shortcut with a known limit gets a code comment in this form: shortcut: <the limit>, <when to upgrade>.
Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, the calibration real hardware needs, anything the user asked for.

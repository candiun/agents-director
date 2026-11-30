# Agents Director

## Project boundaries

- Keep React responsible for editing and presentation. Route desktop operations through typed commands in `ui/library.ts`. Resolve application-data paths in Rust.
- Treat imported Markdown as text. Keep git revisions, runner activity, and repository instructions outside the execution path for ordinary file and library operations.
- Keep Codex protocol code in `crates/codex-runner`. Start a fresh isolated session for each side of any future comparison.
- The project instructions here apply to contributors. The editable starter shipped to users lives in `templates/project-instructions.md`.

## UI/UX principles

For concrete interface patterns and current design decisions, see [docs/interface-design.md](docs/interface-design.md).

### Product thinking

Think through the user's objective before designing the interface. Understand what the user wants to accomplish, how frequently they will perform the action, and what information they need at each stage. Optimize complete workflows rather than individual screens in isolation.

Do not blindly translate requirements into buttons, dialogs, settings or navigation destinations. Challenge unnecessary complexity and propose simpler interaction models when appropriate. Consider removing, combining or restructuring existing elements before introducing new ones.

Prefer a small number of coherent, composable interactions over many specialized workflows. Design for the common case while keeping less frequent use cases accessible.

### Simplicity and discoverability

Every visible element should justify its presence. Remove redundant labels, repeated explanations, unnecessary confirmations, decorative elements and controls that duplicate existing interactions.

Use progressive disclosure. Keep frequently used actions and essential information immediately visible. Place secondary actions in context menus, overflow menus, tooltips or collapsible sections. Do not hide primary functionality merely to achieve visual minimalism.

Prefer direct manipulation over intermediate dialogs. Make selectable objects themselves interactive rather than adding separate buttons to change, open or inspect them. Avoid mandatory setup wizards when users can accomplish the same configuration directly within their workspace.

Use sensible defaults instead of asking users to configure every behavior. Introduce preferences only when there is a meaningful user need or legitimate variation in workflow.

### Visual hierarchy

Establish a clear primary focus for every screen. Give the main content the most space and visual prominence. Supporting controls should remain visually subordinate.

Use typography, alignment, spacing and subtle dividers to establish hierarchy before introducing additional containers, borders, backgrounds or colors. Avoid excessive cards, badges, bordered buttons and nested panels.

Reserve prominent accent-colored buttons for primary actions. Use borderless or subdued controls for secondary actions. Use compact icon-only actions when their meaning is familiar and unambiguous; otherwise, include a concise label.

Keep related controls visually grouped and align them consistently. Avoid unnecessary vertical chrome, repeated headers and oversized empty areas around small controls.

### Visual language

Favor a restrained, native desktop aesthetic inspired by well-designed macOS applications and professional developer tools. Avoid generic web-dashboard styling, oversized headings, excessive corner radii, gradients and decorative shadows.

Use low-saturation colors, neutral surfaces, subtle selection backgrounds and consistent typography. Color should communicate resource identity, selection, state or meaningful differences rather than serve as decoration.

Reuse established resource icons and colors throughout the application. Do not assign different icons to entities of the same type without a meaningful distinction. Icons must accurately communicate their action; avoid symbols that imply unrelated behavior.

Use existing design tokens and reusable components. Maintain consistency across light and dark appearance, including contrast, spacing, typography and interaction states.

### Interaction design

Prioritize editing and navigation workflows. Support familiar desktop conventions, keyboard shortcuts, context menus, drag-and-drop and direct interaction where appropriate.

Preserve the user's working context when switching views. Retain drafts, selections, scroll positions and relevant navigation state. Avoid forcing users to restart workflows or re-enter information.

Prefer reversible, non-destructive actions. Clearly distinguish editable content, temporary copies, read-only references, generated proposals and persisted changes. Require confirmation for consequential or destructive actions, not ordinary navigation.

Design empty, loading, streaming, completed, error and disabled states as part of the feature, not as afterthoughts. Empty states should explain what the user can do next without becoming lengthy tutorials.

Provide immediate, proportionate feedback. Use subtle inline indicators and brief notifications instead of interrupting the user with unnecessary modal dialogs.

### Information presentation

Prioritize information according to its practical value rather than treating all available data equally. Make important metrics prominent and secondary metrics compact.

Make information actionable where possible. Statistics, findings, outlines and comparison results should help users navigate to relevant content or make decisions.

Design for realistic content volumes, including empty collections, long filenames, large documents and deeply nested structures. Use collapsible groups, truncation with tooltips and appropriate scrolling where necessary.

Avoid horizontal overflow outside content that legitimately requires horizontal scrolling, such as source code. Adapt toolbars and layouts gracefully to available space.

### AI-assisted workflows

Keep AI interactions explicit, predictable and non-destructive. Clearly communicate what content is supplied to the model and whether inference is local or remote.

Present AI-generated changes as reviewable proposals. Preserve original content and allow users to inspect, accept, reject or refine changes.

Prefer evidence-based comparisons over arbitrary quality scores or unsupported conclusions. Link findings to relevant source content or generated responses whenever possible.

Do not assume that shorter instructions, fewer tokens or fewer abstractions automatically produce better results. Help users evaluate meaningful trade-offs.

### Onboarding and communication

Explain functionality through concise, contextual guidance and simplified visual examples. Prefer short feature introductions over mandatory interactive tutorials.

Use clear, action-oriented interface language. Avoid implementation terminology, verbose explanations and redundant descriptions when the surrounding interface already communicates the meaning.

Place guidance where it becomes relevant. Allow users to dismiss it and rediscover it later.

### Scope and design judgment

Favor polishing existing workflows over expanding the feature set. Do not introduce new capabilities merely because they appear in a design mockup or would make a screen look more complete.

Distinguish essential functionality from optional enhancements. Implement the simplest coherent version first while preserving reasonable extension points.

Before completing a UI change, review whether anything can be removed, combined, simplified or made more intuitive. Evaluate the result from the user's perspective rather than solely against the implementation requirements.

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

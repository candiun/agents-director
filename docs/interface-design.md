# Interface design

Use the UI/UX principles in `AGENTS.md` when making product decisions. These patterns record how those principles apply to the current desktop interface.

## Layout and controls

- Keep editing and responses prominent. Use compact toolbars, aligned controls, subtle dividers, and existing theme colors instead of decorative containers or dashboard styling.
- Give each pane its own navigation. Avoid global controls that repeat pane actions, and keep secondary actions in context menus when the primary workflow remains discoverable.
- Use a prominent primary action for the most likely next step and quieter secondary actions. Label icon-only controls with accessible names and tooltips.
- Reuse resource icons and colors. Keep illustrations restrained, and adapt mockups to existing spacing and light and dark themes.
- Avoid presenting placeholder names or token counts as real data when an item has not been chosen. Keep empty response views accessible and explain the next action briefly.

## Dialogs and feedback

- Keep dialogs focused on one decision. Use a clear title, short description, accessible field label, explicit primary action, and a way to cancel or close with Escape.
- Show loading, disabled, and error states in place. Preserve the user's input when a request fails.
- Confirm before replacing a draft or discarding work. For external changes, preserve snapshots until the user explicitly updates them, and keep previous pass inputs unchanged.
- Highlight the actual drop target and route a drop to the indicated destination. Preserve editing state and provide useful feedback if a source cannot be read.

## AI and source context

- Distinguish current drafts, shared reference snapshots, and historical pass inputs. Keep both candidates on the same frozen context for a pass.
- Show evidence and uncertainty rather than inventing quality scores or declaring a winner. Identify when current inputs differ from the selected pass.
- State which remote service or source is supported, and make clear when instructions or references are sent to a model.

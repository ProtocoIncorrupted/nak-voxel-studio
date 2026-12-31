# Changes

## 1.1.0 · Studio workflow update

- Start on an empty entity with a Root bone and Add brush. Add your first voxel directly, start another model from the toolbar, or open the Ember Fox and Sunberry Pop examples. Replacing a dirty project warns before proceeding; undo restores the previous document and its saved state.
- Orbit in perspective with a selectable field of view. Reset to 45° or choose an orthographic axis view. Model data stays unchanged when the lens changes.
- Pair a local Codex or Claude Code agent through the included stdio MCP server. Copy the setup instructions in AI Agent, explicitly share a bounded model snapshot, review suggested edits and undo a batch in one step. The hosted or standalone page alone is not an MCP server. Offline recipes are separately labeled and never presented as a live agent.
- Use the inspector's key timing dialog to select overlapping keys, seek or move a key by frame, and keep keyboard focus after retiming. Occupied and invalid frames are rejected.
- Connected paint fill respects hidden bones and ancestors and preserves hidden face paint. Keyboard face selection retains focus. File toggles reliably, Export initially focuses the first checkbox, Help starts at its title and Add Bone restores toolbar focus.

## 1.0.1

- File, asset, view and bone menus now support keyboard navigation and return focus on dismissal. Dialogs expose their titles, focus the first field and keep actions reachable on short screens. Enter on a checkbox no longer submits the dialog.
- Dragging from empty space in Paint orbits the model. The face editor identifies the bone and coordinates, outlines the visible face, and clears hidden targets. Keyboard focus stays on swatches and pixels after edits.
- Enter and Space seek a focused key. Left and right arrows move it one 0.05-second tick, rejecting occupied times. Dragging previews the retimed pose before drop. The ruler shows fractional durations accurately.
- Restored camera, grid, zoom, fit and timeline deletion controls on compact screens. Improved contrast on primary buttons. Desktop use remains recommended, especially for dense timelines and very small screens.

## 1.0.0

Initial offline editor, original samples and Bedrock add-on exporter. See the [original validation report](TEST-REPORT.md).

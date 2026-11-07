# Space layout and behavior

## Space cells, replacement and deletion

Hint: Space layout, resize Space, dimensions, playable mask, board, initial placements, starting Items, player start, space_collection, space_read, create_space, edit_space, edit_space_cells, delete_space, coordinates, occupancy, Inventory, deletion blockers

Discover exact Space UIDs and the current token with `space_collection`, using UID/title search and pagination. The collection quotes and escapes multiline names and IDs. Pass an available `structuredContent.previous` or `structuredContent.continue` call directly to `callTool` to change pages with the same search and limit. `space_read({ format: "text" })` includes occupied/free counts, zero-based ASCII axes (X right, Y down), a per-placement Item/coordinate legend and deletion blockers. Board dimensions are limited to 64 cells per axis. `space_read({ format: "json" })` returns complete canonical JSON `{ token, space }`, including `uid`, `title`, `width`, `height`, `mask` and `board: [{ itemUid, x, y }]`. `mask: [{ x, y }]` lists disabled cells; `[]` is the full rectangle. Text maps show disabled cells as `#` and exclude them from capacity. Multiline names and IDs in headers and legends are quoted and escaped on one line.

Create, edit and cell edits use serialized input; their exact schemas are `urn:serakki:schema:mcp:create-space-input`, `urn:serakki:schema:mcp:edit-space-input` and `urn:serakki:schema:mcp:edit-space-cells-input`. All mutations require a current project token and return a new one in `structuredContent.token`. `create_space` returns the generated immutable UID in `structuredContent.spaceUid`, ready to pass to `space_read`. Omitted dimensions use project authoring defaults and an omitted board is empty. Enable startup through `set_start_space`; select the UID in Space/Inventory operations.

For a local edit, pass `region: { x, y, width, height }` to text `space_read`. The rectangle must fit inside the Space. Its map and legend use original Board coordinates and placement symbols. Occupied and free counts cover the selected rectangle. Use the token from that read in `edit_space_cells`.

`edit_space` patches title, dimensions, complete mask or complete board. Omitted fields stay unchanged; read `space_read({ format: "json" })` and preserve unchanged cells before replacing board. Shrinking trims retained mask coordinates outside the new dimensions and rejects stranded Items. New cells start enabled. A completely disabled Space is invalid. Initial Items must occupy enabled cells; replace mask and board in the same guarded patch when both change. Focused Space writes preserve sibling Spaces and start assignments.

Studio's Space and Project Board forms retain Items on disabled cells as recoverable draft guides. Save removes those placements from the admitted config; Project Save applies that projection after merging the draft's field changes with the current project. Enabling a cell again before Save retains its Item. Out-of-bounds placements still reject Save. This form-only projection does not change MCP admission or the portable Space contract.

The Space Board detail and editor fit the complete rectangular grid into their available viewport with square cells. The editor's tools scroll independently. Brush strokes and Item drags retire if the grid moves or resizes before release, preserving the draft instead of applying a new target under a changed layout. Other BoardGrid consumers keep their existing scrolling layout.

General detail and editing show a passive Three.js preview of the authored Space at 12:00, using its assigned Atmosphere, mask, placements and base Item Materials. The form projects its current draft; masked and out-of-bounds draft guides are omitted from the preview without changing the draft or Save validation. The preview shares the existing Atmosphere/Material renderer and its replaceable resource lifetime. It starts no Worker, gameplay clock, reactions, interaction or persistence, and does not evaluate conditional Materials.

`edit_space_cells` accepts 1–100 ordered changes with zero-based coordinates. `place` requires an empty cell; `replace`/`remove` an occupied cell; `move` an occupied source and an empty destination. Every step, Item reference and enabled destination validates before any write; invalid input rejects the whole batch. The single-Space batch uses one accepted memory commit and snapshot autosave. Across Spaces, separate writes can leave the earlier one committed if a later write fails.

`delete_space` accepts `{ spaceUid, token }`. Read `space_read({ format: "text" })` first; initial-Space assignments, Space outcomes and Inventory destinations block deletion with exact reference paths. Remove or reassign those references explicitly. There is no cascading cleanup or reassignment.

## Starting Space and execution origin

Hint: initial Space, player start, origin, set_start_space, remove_start_space

`start.currentSpaceUid` selects the player's initial Space and must occur in `start.initialSpaceUids`. `set_start_space` enables eager initialization; change the current selection through token-guarded `edit_project.patch.start`, retaining `time` and the complete initial list. Initial Item placements belong to `space.board`. Space `origin` is the spatial anchor for its own behavior; it is not a player spawn position. Read `knowledge({ topic: "gameplay-spaces" })` for instance, Inventory and origin semantics.

## Space Lines and consumers

Hint: create_space edit_space space_read Lines Reactions Interval origin

Read `space_read({spaceUid, format: "json"})` and its token before authoring behavior. `create_space` and `edit_space.patch` accept the canonical Space-local `conditions`, `reactions`, `interval[]` and optional `origin`. Collections replace their complete field, omitted keys preserve peers. Optional origin/reactions/interval accept `null` in an edit to clear them. Keep Line UIDs when editing; Line UIDs remain project-unique. Group, Condition and Reaction UIDs are local to their authored Item or Space. Each Reaction owns a direct `sequence`, `roll` or `roll-set` Outcome plan with an optional Available Condition. Each timer owns either weighted Lines or a direct Outcome plan. Shape, supported operations, usable origin and changed Space references are admitted before one token-guarded publication.

Space Interval Lines may consume Board materials or pay queried Item Counters. Direct Reactions have no Line inputs. They have no Self Item or Inventory owner: Item-only operations and Self Counter facts reject, including Lines and Rules nested in their owners. A masked default center needs explicit enabled `origin: {x,y}`. Each Space Interval owns its UID and period; pulses retry next period and never implicitly reset or delete the room. Studio edits Conditions and Reactions; Space timers remain available through canonical configuration and MCP only. `space_read` text summarizes origin and behavior; use complete JSON before replacing a collection. Graph owner IDs are `space:<UID>`; SQL shared logic joins use namespaced `owner_id`, with `owner_space_uid` instead of a fabricated `owner_item_uid`.

Atmosphere Outcomes use the shared Outcome editor and existing Atmosphere picker for both Item and Space owners. The required `atmosphereUid` is a guarded reference; replace it with another valid choice before deleting the definition. Save does not clear it automatically. Schema discovery exposes `AtmosphereOutcomeSchema`; Graph discovery exposes `atmosphere-outcome` as a reference, and SQL exposes `outcomes.atmosphere_uid`. Read the gameplay handbook for captured-instance targeting, smooth free retargeting and reset semantics.

## Reading JSON for the examples

These JavaScript examples use callable MCP tools. `jsonDocument` below decodes one `_json` response; formatted text readers, including Notes, are not JSON. Stop on tool errors. Bind symbolic UIDs and line selections from discovery in the current project; coordinates are examples to adapt to its actual layout.

```js
function jsonDocument(response) {
  if (response.isError) throw new Error('MCP read failed');
  const text = response.content.find(block => block.type === 'text');
  if (!text) throw new Error('Missing JSON document');
  return JSON.parse(text.text);
}
```

## Move a placement between Spaces

Schema: `urn:serakki:schema:mcp:edit-space-cells-input`. Discover Space UIDs and read the cells you plan to edit. A text map with `region` gives you the coordinates and token for the write. The examples below use JSON reads to show how to reuse the token in JavaScript.

```js
const source = jsonDocument(await space_read({ format: "json", spaceUid: bagSpaceUid }));
const removed = await edit_space_cells({ input: JSON.stringify({
  token: source.token, spaceUid: bagSpaceUid,
  changes: [{ type: 'remove', x: 5, y: 1 }]
}) });
if (removed.isError) throw new Error('Source removal failed; reread before continuing');
const destination = jsonDocument(await space_read({ format: "json", spaceUid: startSpaceUid }));
await edit_space_cells({ input: JSON.stringify({
  token: destination.token, spaceUid: startSpaceUid,
  changes: [{ type: 'place', x: 4, y: 3, itemUid: noteUid }]
}) });
```

**Pitfall:** coordinates are zero-based; place requires an empty cell, remove an occupied one. Across Spaces these are two serialized writes, without aggregate rollback: failure of the second can leave the first committed. Reread both before recovery. Within one Space, use one change `{ type: 'move', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } }`; ordered changes validate together before one commit.

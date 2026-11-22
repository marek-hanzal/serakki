# Space layout

## Space cells, replacement and deletion

Hint: Space layout, resize Space, dimensions, playable mask, board, initial placements, starting Items, player start, space_collection, space_read, create_space, edit_space, edit_space_cells, delete_space, coordinates, occupancy, Inventory, deletion blockers, add a Space

- Coordinates are zero-based, X right, Y down; each axis is at most 64 cells. Read the map with `space_read({ spaceUid, map: true })` before choosing cells: `map[i]` is row `y = region.y + i`, cells are unpadded and joined by single spaces, so the j-th token of the row split on single spaces is `x = region.x + j` (`.` empty playable, `#` disabled, letters are placements named in `legend`). `region` crops a large Space.
- `mask` lists **disabled** cells; `[]` means the full rectangle is playable. A fully disabled Space is invalid.
- New Space: get an `atmosphereUid` from `atmosphere_collection` (or `create_atmosphere`), then `create_space`; a Space is reachable only through start assignment, a Space Outcome or an Inventory destination.
- `edit_space` replaces `mask` and `board` whole. Change both in one patch when initial Items must move off newly disabled cells. Shrinking rejects stranded Items; new cells start enabled.
- `edit_space_cells` changes: `place` (empty enabled cell), `replace` / `remove` (occupied), `move` `{ from, to }` (occupied source, empty enabled destination). Prefer it over resending `board`.
- `delete_space` rejects while start assignments, Space Outcomes, Inventory destinations or Rules reference it; `space_read` lists them in `deletionBlockers`. Remove them yourself.

## Starting Space

Hint: initial Space, player start, initialSpaceUids, edit_project start

- `start` is `{ time, currentSpaceUid, initialSpaceUids }`. `currentSpaceUid` is where the player begins and must be in `initialSpaceUids`.
- Change `initialSpaceUids` or `currentSpaceUid` with `edit_project({ patch: { start } })`: read `start`, change it and send the whole section back, keeping `time`.
- Starting Items are the Space's `board` placements. Runtime meaning: `gameplay-spaces`.

## Move a placement between Spaces

Hint: edit_space_cells move placement between Spaces token

```js
// jsonDocument: overview → Results and tokens
const source = jsonDocument(await space_read({ spaceUid: bagSpaceUid }));
const removed = jsonDocument(await edit_space_cells({ input: JSON.stringify({
  token: source.token, spaceUid: bagSpaceUid,
  changes: [{ type: 'remove', x: 5, y: 1 }]
}) }));
await edit_space_cells({ input: JSON.stringify({
  token: removed.token, spaceUid: startSpaceUid,
  changes: [{ type: 'place', x: 4, y: 3, itemUid: letterUid }]
}) });
```

**Pitfall:** across Spaces these are two commits. If the second fails, the first stays committed; reread both Spaces before recovering. Within one Space use a single `move` change instead.

# Space layout

## Space cells, replacement and deletion

- Coordinates are zero-based, X right, Y down; each axis is at most 64 cells. Read the map with `space_read({ spaceUid, map: true })` before choosing cells.
- `mask` lists **disabled** cells; `[]` means the full rectangle is playable. A fully disabled Space is invalid.
- New Space: get an `atmosphereUid` from `atmosphere_collection` (or `create_atmosphere`), then `create_space`; Use its UID as the starting Space, a navigation or placement destination, or a reset layout.
- `edit_space` replaces `mask` and `board` whole. Change both in one patch when initial Items must move off newly disabled cells. Shrinking rejects stranded Items; new cells start enabled.
- `edit_space_cells` changes: `place` (empty enabled cell), `replace` / `remove` (occupied), `move` `{ from, to }` (occupied source, empty enabled destination). Prefer it over resending `board`.
- `delete_space` never cascades: remove each `deletionBlockers` entry of `space_read` yourself.

## Starting Space

- `start` is `{ timeOfDayMs, currentSpaceUid }`. `currentSpaceUid` is where the player begins. Global navigation and Item placement destinations initialize automatically at startup.
- Change `currentSpaceUid` with `edit_project({ patch: { start } })`: read `start`, change it and send the whole section back, keeping `timeOfDayMs`.
- Starting Items are the Space's `board` placements. Runtime meaning: `gameplay-spaces`.

## Move a placement between Spaces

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

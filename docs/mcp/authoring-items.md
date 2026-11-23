# Item and Line authoring

## Create, edit and batch Items

- `create_item` generates the Item UID. You supply numeric Line, Interval, Interaction and Condition UIDs (`overview` → UIDs).
- Omitted on create: Artwork uses the first Material, `ui: "detail"`, `trigger: "open"`, no Production.
- Each `patch` replaces every supplied top-level field whole; omitted fields stay; `null` clears an optional field. A rename is `patch: { title }`. The batch validates as a whole, so a Line UID may move between Items.
- Use `edits` for one recipe, Condition, Counter, Interval or Interaction (topic `authoring-logic`). Use a `patch` to change `ui`, `trigger`, `artwork`, `lighting` or a whole field.

```js
await create_item({ input: JSON.stringify({
  token, title: 'Campfire', ui: 'action', trigger: 'action',
  production: { lines: [{
    uid: 2914837201, title: 'Cook', runtimeMs: 5000,
    input: [{ type: 'materials', query: { selector: { type: 'item', itemUid: rawMeatUid }, distance: 'close' }, quantity: 1 }],
    outcome: { type: 'sequence', outcome: [
      { type: 'item', subject: 'item', itemUid: cookedMeatUid, quantity: { min: 1, max: 1 }, placement: 'drop' }
    ] }
  }] }
}) });
```

**Pitfall:** resource references must exist and have the right type. `artwork.materialUid` is a Material UID (from `project_json.materials`); a Line's `artwork` is an Artwork UID. An Item UID is never an Artwork UID. Wrong references reject before any write.

## Create a new Item end to end

1. Artwork: reuse one from `artwork_collection`, or `artwork_import({ file, token })` a square transparent image → receipt `artworkId`; then `rename_artwork({ artworkId, title, token })`. Generation rules: `authoring-resources`.
2. Material: `create_materials({ input: JSON.stringify({ token, materials: [{ title, artworkUid: artworkId }] }) })` → receipt `materialUids[0]`.
3. Item: `create_item` with `artwork: { materialUid, scale: 1 }` plus its behavior → receipt `itemUids[0]`. Without `artwork` it silently uses the project's first Material.
4. Place: find the Space with `space_collection`, pick an empty enabled cell from `space_read({ spaceUid, map: true })`, then `edit_space_cells` with `{ type: "place", x, y, itemUid }`. New Space first: `authoring-spaces`.
5. Verify: `board_command` `reset` then `instances` with `{ itemUid }` proves the placement; add `screenshot` to check the artwork and `start_line` / `tick` for its recipe (`board`).

Chain each receipt's `token` into the next step.

## Change one Item description without replacing its behavior

A scalar field is a one-field `patch`, e.g. `patch: { description }`, with the token from `item_collection` or the `item_read` summary; no complete Item read is needed.

**Pitfall:** change one Interaction with an `interactions` edit by its UID; a `patch.interactions` replaces every rule. Never rebuild unrelated behavior from memory.

## Item deletion and force cleanup

- Preview with `item_delete_impact` immediately before `delete_item`. `force: true` also removes cleanable references (recipes, Intervals, interaction plans, selector rules, Space placements) as listed in `forceCleanup`; when `forceDeleteError` names references force cannot remove, fix those first, then preview again.

**Pitfall:** Rules on other Items that query the deleted Item (including Pattern cells) block even force deletion; edit those Conditions first. Force deletion that would leave an Action Item without its single recipe rejects; change its `ui`/`trigger` first.

# Item and Line authoring

## Compact discovery and focused reads

Hint: item_collection item_read summary sections fields artwork items_json item_section_read production lines

- `item_collection` finds Item `{ uid, title }` pairs (fuzzy search over titles and complete descriptions).
- `item_read({ itemUid })` returns a summary `{ token, uid, title, ui, trigger, materialUid, groups?, description?, sections }` with the complete description; `sections` counts the authored counters, conditions, production.lines, interval and interactions. Read one counter, condition, Line or Interval with `item_section_read`; read interactions with `item_read({ itemUid, fields: ["interactions"] })`.
- Read only what you change: `item_read({ itemUid, fields: ["uid", "artwork"] })` returns `{ token, fields, item }` with just those top-level fields.
- For a few recipes: `item_section_read({ itemUid, section: "production.lines", view: "index" })`, then read each chosen `uid`.
- `items_json({ itemUids })` reads complete Items (up to 50) with one token.

## Chaining committed Item writes

Hint: receipt token create_item edit_items delete_item generated UID itemUids lineUids

`create_item`, `edit_items` and `delete_item` return the receipt `{ itemUids, lineUids?, token }` (`jsonDocument`: `overview` → Results and tokens).

```js
const receipt = jsonDocument(await edit_items({ input: JSON.stringify({
  token: currentToken, items: [{ itemUid, patch: { title: 'New title' } }]
}) }));
await edit_items({ input: JSON.stringify({
  token: receipt.token,
  items: [{ itemUid: otherItemUid, patch: { description: 'Related change' } }]
}) });
```

## Create, edit and batch Items

Hint: create_item edit_items rename title Action lineUid UID token replacement

- `create_item` generates the Item UID. You supply numeric Line, Interval, Interaction and Condition UIDs (`overview` → UIDs).
- Omitted on create: Artwork uses the first Material, `ui: "detail"`, `trigger: "open"`, no Production.
- `ui` or `trigger` `"action"` requires exactly one Production recipe (see `gameplay-model` → Items).
- `edit_items` patches 1–20 distinct Items in one commit; a single Item is a one-entry batch.
- Each `patch` replaces every supplied top-level field whole; omitted fields stay; `null` clears an optional field. A rename is `patch: { title }`. The whole batch validates against its final state (a Line UID may move between Items); any error writes nothing.
- Use `edit_item_sections` for one recipe, Condition, Counter or Interval (topic `authoring-logic`). Use an Item patch to change `interactions`, `ui`, `trigger`, `artwork` or `lighting`.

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

Hint: new item create_item artwork_import rename_artwork create_materials materialUid edit_space_cells place Board spawn verify

1. Artwork: reuse one from `artwork_collection`, or `artwork_import({ file, token })` a square transparent image → receipt `artworkId`; then `rename_artwork({ artworkId, title, token })`. Generation rules: `authoring-resources`.
2. Material: `create_materials({ input: JSON.stringify({ token, materials: [{ title, artworkUid: artworkId }] }) })` → receipt `materialUids[0]`.
3. Item: `create_item` with `artwork: { materialUid, scale: 1 }` plus its behavior → receipt `itemUids[0]`. Without `artwork` it silently uses the project's first Material.
4. Place: find the Space with `space_collection`, pick an empty enabled cell from `space_read({ spaceUid, map: true })`, then `edit_space_cells` with `{ type: "place", x, y, itemUid }`. New Space first: `authoring-spaces`.
5. Verify: `board_command` `reset` then `instances` with `{ itemUid }` proves the placement; add `screenshot` to check the artwork and `start_line` / `tick` for its recipe (`board`).

Chain each receipt's `token` into the next step.

## Change one Item description without replacing its behavior

Hint: edit_items description patch field

```js
await edit_items({ input: JSON.stringify({
  token: currentToken,
  items: [{ itemUid, patch: { description: '# Welcome\n\n> **You are the god here.** Try things together.' } }]
}) });
```

The token and `itemUid` can come from `item_collection` or the `item_read` summary; no complete Item read is needed for a scalar field.

**Pitfall:** to edit `interactions`, read the current array, change only the intended rule and send the whole array. Never rebuild unrelated behavior from memory.

## Item deletion and force cleanup

Hint: item_delete_impact delete_item force blockers cleanup interval timer token

1. Call `item_delete_impact({ itemUid })` immediately before deleting; copy its token.
2. `references[]` lists each reference's exact `path`, `forceDeletable` and `message`. Empty means safe. Otherwise `forceCleanup` lists what `force: true` would remove, or `forceDeleteError` says why force cannot run.
3. Safe `delete_item({ itemUid, token })` rejects any reference.
4. `force: true` also removes cleanable references (recipes, interaction plans, selector rules, Space placements). Fix references with `forceDeletable: false` first, then preview again.

**Pitfall:** Rules on other Items that query the deleted Item (including Pattern cells) block even force deletion; edit those Conditions first. Force deletion that would leave an Action Item without its single recipe rejects; change its `ui`/`trigger` first.

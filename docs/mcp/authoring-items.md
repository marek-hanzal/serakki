# Item and Line authoring

## Compact discovery and focused reads

Hint: item_collection response compact full item_read fields artwork item_section_read production lines

- `item_collection` finds Item UIDs (fuzzy search over titles and complete descriptions). `response: "full"` adds previews, appearance and JSON read calls.
- Read only what you change: `item_read({ itemUid, format: "json", fields: ["uid", "artwork"] })` returns just those top-level fields plus the token.
- For a few recipes: `item_section_read({ itemUid, section: "production.lines", view: "index" })`, then read each chosen `uid`.
- Omit `fields` for the complete Item; `items_json` reads several complete Items with one token.

## Chaining committed Item writes

Hint: structuredContent receipt token create_item edit_item edit_items rename_item delete_item generated UID

`create_item`, `edit_item`, `edit_items`, `rename_item` and `delete_item` return `structuredContent: { status: "success", token, itemUids, lineUids? }`.

```js
const response = await edit_item({ input: JSON.stringify({
  itemUid, token: currentToken, patch: { title: 'New title' }
}) });
if (response.isError) throw new Error('Item edit failed');
await edit_items({ input: JSON.stringify({
  token: response.structuredContent.token,
  items: [{ itemUid: otherItemUid, patch: { description: 'Related change' } }]
}) });
```

## Create, edit and batch Items

Hint: create_item edit_item edit_items rename_item Action lineUid UID token replacement

- `create_item` generates the Item UID. You supply numeric Line, Interval, Interaction and Condition UIDs (`overview` → UIDs).
- Omitted on create: Artwork uses the first Material, `ui: "detail"`, `trigger: "open"`, no Production.
- `ui` or `trigger` `"action"` requires exactly one Production recipe (see `gameplay-model` → Items).
- `edit_item` `patch` replaces each supplied top-level field whole; omitted fields stay; `null` clears an optional field.
- `rename_item({ itemUid, title, token })` changes only the title.
- `edit_items` patches 1–20 distinct Items in one commit. The whole batch validates against its final state (a Line UID may move between Items); any error writes nothing.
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

1. Artwork: reuse one from `artwork_collection`, or `artwork_import({ file, token })` a square transparent image → `structuredContent.artworkId`; then `rename_artwork({ artworkId, title, token })`. Generation rules: `authoring-resources`.
2. Material: `create_materials({ input: JSON.stringify({ token, materials: [{ title, artworkUid: artworkId }] }) })` → `structuredContent.materialUids[0]`.
3. Item: `create_item` with `artwork: { materialUid, scale: 1 }` plus its behavior → `structuredContent.itemUids[0]`. Without `artwork` it silently uses the project's first Material.
4. Place: find the Space with `space_collection`, pick an empty enabled cell from `space_read({ spaceUid, format: "text" })`, then `edit_space_cells` with `{ type: "place", x, y, itemUid }`. New Space first: `authoring-spaces`.
5. Verify: `board_command` `reset` then `instances` with `{ itemUid }` proves the placement; add `screenshot` to check the artwork and `start_line` / `tick` for its recipe (`board`).

Chain each receipt's `structuredContent.token` into the next step.

## Change one Item description without replacing its behavior

Hint: edit_item description patch field

```js
await edit_item({ input: JSON.stringify({
  itemUid, token: currentToken,
  patch: { description: '# Welcome\n\n> **You are the god here.** Try things together.' }
}) });
```

The token and `itemUid` can come from `item_collection` or text `item_read`; no full JSON read is needed for a scalar field.

**Pitfall:** to edit `interactions`, read the current array, change only the intended rule and send the whole array. Never rebuild unrelated behavior from memory.

## Item deletion and force cleanup

Hint: item_delete_impact delete_item force blockers cleanup interval timer token

1. Call `item_delete_impact({ itemUid })` immediately before deleting; copy its token.
2. `structuredContent.references[]` lists each reference's exact `path`, `forceDeletable` and `message`. Empty means safe.
3. Safe `delete_item({ itemUid, token })` rejects any reference.
4. `force: true` also removes cleanable references (recipes, interaction plans, selector rules, Space placements). Fix `[blocks force delete]` references first, then preview again.

**Pitfall:** Rules on other Items that query the deleted Item (including Pattern cells) block even force deletion; edit those Conditions first. Force deletion that would leave an Action Item without its single recipe rejects; change its `ui`/`trigger` first.

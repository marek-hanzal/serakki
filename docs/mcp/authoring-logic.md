# Item logic and atomic bindings

The examples decode results with `jsonDocument` (`overview` → Results and tokens).

## Addressed Item entries and atomic bindings

- `item_read({ itemUid, at })` indexes one collection; `item_read({ itemUid, at, uid })` reads one entry. `edit_items` `edits` (1–20 per Item) run in order:
  - `create` appends a complete `value` with a fresh numeric UID you choose (`overview` → UIDs).
  - `replace` keeps the position and replaces the **whole** entry; omitted optional fields are cleared.
  - `delete` `{ operation, at, uid }` does not cascade. `order` `{ operation, at, uids }` lists every current UID once.
- Only the final state of the whole call validates, so one call can create a Condition and bind it, remove a gate and its now-unused Condition, or edit several Items in one commit.
- Deleting the last Interval or Interaction removes that field. `production.lines` edits need existing Production; add or remove the capability with `patch: { production }`.
- A `patch` field and an edit may not change the same field in one Item entry.
- Value schemas: `schema({ id: "ItemEditSchema" })`.

## Change one Counter's initial value

- Project `counters` is the global catalogue of `{ uid, title }`, edited with `edit_project`. It has no values or bounds.
- Each Item's `counters` holds `{ uid, initial, min?, max? }` for new instances. Enter whole numbers and provide at least one bound containing the initial value.

```js
const current = jsonDocument(await item_read({ itemUid, at: 'counters', uid: counterUid }));
jsonDocument(await edit_items({ input: JSON.stringify({
  token: current.token,
  items: [{ itemUid, edits: [{ operation: 'replace', at: 'counters', value: { ...current.value, initial: 3 } }] }]
}) }));
```

## Create a Condition and bind it in one commit

```js
const readyConditionUid = 3401927766; // fresh: absent from every project read
const recipe = jsonDocument(await item_read({ itemUid, at: 'production.lines', uid: recipeUid }));
await edit_items({ input: JSON.stringify({ token: recipe.token, items: [{ itemUid, edits: [
  { operation: 'replace', at: 'production.lines', value: { ...recipe.value, available: readyConditionUid } },
  { operation: 'create', at: 'conditions', value: {
    uid: readyConditionUid, title: 'Ready',
    root: { type: 'range', query: { selector: { type: 'item', itemUid: requiredItemUid }, distance: 'any' }, min: 1 }
  } }
] }] }) });
```

- Conditions are Item-local: every gate on an Item references a Condition UID on that same Item. The same UID on another Item is a different Condition.
- A Condition `root` is one Rule or a group `{ type: "group", uid, title, operator: "and" | "or", not?, children }`. Group UIDs are unique across the Item's Conditions.
- Each Rule may carry `not` and one English `hint` shown when it blocks.
- Rule types and their meaning: `gameplay-rules`.
- To change a recipe's duration, replace its `production.lines` entry with a new `runtimeMs`.

## Item groups and selectors

- A selector is `{ type: "item", itemUid }`, `{ type: "group", groupUid }` or `{ type: "any" }`. No lists, nesting or boolean expressions.
- Selectors are used by Rule queries, Pattern cells, material inputs, Move targets and Apply/Receive rules. Spawn and Replace always name one exact `itemUid`.
- Project `groups` is the catalogue of `{ uid, title }` (title ≤ 80 chars). Create or rename Groups with `edit_project`.
- Membership lives only on Items as `groups: [groupUid]`; set it with `edit_items`.
- An empty Group is valid and matches nothing. Renaming keeps every reference.
- Deleting a Group through `edit_project` requires removing all memberships first; any selector referencing it blocks deletion.
- Group facts are evaluated per definition membership: two separate Group Rules may be satisfied by different Items.

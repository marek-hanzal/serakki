# Item logic and atomic bindings

## Reading JSON for the examples

`item_section_read` and every `_json` / `format: "json"` read return one JSON document in a text block. The examples decode it with this helper:

```js
function jsonDocument(response) {
  if (response.isError) throw new Error('MCP read failed');
  const text = response.content.find(block => block.type === 'text');
  if (!text) throw new Error('Missing JSON document');
  return JSON.parse(text.text);
}
```

## Focused Item sections and atomic bindings

Hint: item_section_read edit_item_sections Counter RuleSet Condition Production Interval Action atomic batch ordering clear preserve

- Sections: `counters`, `conditions`, `production`, `production.lines`, `interval`.
- `item_section_read({ itemUid, section, view: "index" })` lists `{ uid, title }`; add `uid` to read one complete definition. Each read carries the token.
- `edit_item_sections({ input: JSON.stringify({ itemUid, token, operations }) })` applies 1–20 operations to one Item in one commit:

| Operation | Payload |
| --- | --- |
| `create` | `{ operation, section, value }`; `value` is a complete definition with a fresh numeric UID you choose (`overview` → UIDs). Appends. |
| `replace` | Same shape with an existing UID. Keeps position; replaces the **whole** definition (omitted optional fields are cleared). |
| `delete` | `{ operation: "delete", section, uid }`. No cascade. |
| `order` | `{ operation: "order", section, uids }` listing every current UID once. |
| `clear` | `{ operation: "clear", section: "production" \| "interval" }` removes the capability and its definitions. |

- Unaddressed definitions and other sections stay untouched; you never resend peers.
- Only the final state validates, so one batch can create a Condition and bind it, or remove a gate and its now-unused Condition.
- Deleting the last Interval removes the `interval` field.
- To add Production to an Item that has none, or to change `ui`/`trigger`, use `edit_item`.
- Success: `structuredContent: { status, token, itemUids, changes: [{ operation, section, uids }] }`.

## Change one Counter's initial value

Hint: Counter initial bounds counters catalogue counterUid

- Project `counters` is the global catalogue of `{ uid, title }`, edited with `edit_project`. It has no values or bounds.
- Each Item's `counters` holds `{ uid, initial, min?, max? }` for new instances; at least one bound is required and `initial` must fit them. Values round to hundredths.

```js
const current = jsonDocument(await item_section_read({ itemUid, section: 'counters', uid: counterUid }));
const response = await edit_item_sections({ input: JSON.stringify({
  itemUid, token: current.token,
  operations: [{ operation: 'replace', section: 'counters', value: { ...current.value, initial: 3 } }]
}) });
if (response.isError) throw new Error('Counter edit failed');
```

## Create a Condition and bind it in one commit

Hint: item_section_read edit_item_sections root conditions fixed duration local owner UID
Hint: available runWhile visible bind

```js
const readyConditionUid = 3401927766; // fresh: absent from every project read
const recipe = jsonDocument(await item_section_read({ itemUid, section: 'production.lines', uid: recipeUid }));
await edit_item_sections({ input: JSON.stringify({ itemUid, token: recipe.token, operations: [
  { operation: 'replace', section: 'production.lines', value: { ...recipe.value, available: readyConditionUid } },
  { operation: 'create', section: 'conditions', value: {
    uid: readyConditionUid, title: 'Ready',
    root: { type: 'range', query: { selector: { type: 'item', itemUid: requiredItemUid }, distance: 'any' }, min: 1 }
  } }
] }) });
```

- Conditions are Item-local: every gate on an Item references a Condition UID on that same Item. The same UID on another Item is a different Condition.
- A Condition `root` is one Rule or a group `{ type: "group", uid, title, operator: "and" | "or", not?, children }`. Group UIDs are unique across the Item's Conditions.
- Each Rule may carry `not` and one English `hint` shown when it blocks.
- Rule types and their meaning: `gameplay-rules`.
- To change a recipe's duration, replace its `production.lines` record with a new `runtimeMs`.

## Item groups and selectors

Hint: groups GroupSchema SelectorSchema item_groups edit_project edit_items membership materials Apply Receive Any

- A selector is `{ type: "item", itemUid }`, `{ type: "group", groupUid }` or `{ type: "any" }`. No lists, nesting or boolean expressions.
- Selectors are used by Rule queries, Pattern cells, material inputs, Move targets and Apply/Receive rules. Spawn and Replace always name one exact `itemUid`.
- Project `groups` is the catalogue of `{ uid, title }` (title ≤ 80 chars). Create or rename Groups with `edit_project`.
- Membership lives only on Items as `groups: [groupUid]`; set it with `edit_item` / `edit_items`.
- An empty Group is valid and matches nothing. Renaming keeps every reference.
- Deleting a Group through `edit_project` requires removing all memberships first; any selector referencing it blocks deletion.
- Group facts are evaluated per definition membership: two separate Group Rules may be satisfied by different Items.

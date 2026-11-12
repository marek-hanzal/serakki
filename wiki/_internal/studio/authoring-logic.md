# Item logic and atomic bindings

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

## Reusable logic catalogues

Hint: item_section_read edit_item_sections root conditions fixed duration local owner UID

Start a small change with `item_section_read({ itemUid, section: "conditions", uid })`; use `view: "index"` without `uid` to discover a collection's titles and UIDs in authored order. Then pass the selected `uid` to read the complete definition. Omit both parameters for the full section. Each read includes the current token. Inspect registered `RuleSchema`, `ConditionGroupSchema`, `ConditionSchema`, `ProductionLineSchema` and `InitialCounterSchema` with `schema`, then use `edit_item_sections` to change one local definition and its uses together; replace `production.lines` records to edit their fixed numeric `runtimeMs`. Counter bounds are plain numbers on Item initial `counters` records. Project `counters` is the global UID/name catalogue, edited through `edit_project`; it contains no bounds or values. Peers stay without being read or resubmitted. Conditions remain Item-local. Full `item_read` and whole-array patches remain available for broad work.

A named Condition stores one `root` Rule or a group `{ type: "group", uid, title, operator, not?, children }`. A group combines ordered, nonempty children with `and` or `or`, and may contain further groups. Group and primitive NOT apply to their own results. Group UIDs are unique across the owner's Conditions. Every gate resolves on its owning Item. Production `runtimeMs` is a fixed nonnegative whole-millisecond number. Counter `min` / `max` are fixed numeric endpoints with at least one supplied; `initial` must fit their inclusive range. Each Rule has one optional `hint` explaining a blocking requirement; primitive/group NOT uses that same authored hint. Rule queries may reference other Items. Missing local references reject before publication. A Rule on another Item blocks deletion of its queried Item, including Force; remove that authored Rule reference first. An Item's own logic is removed with it and does not block its deletion.

## Focused Item sections and atomic bindings

Hint: item_section_read edit_item_sections Counter RuleSet Condition Production Interval Action atomic batch ordering clear preserve

Read `urn:serakki:schema:mcp:edit-item-sections-input` through `schema` before writing. Both tools require exact `itemUid`. Read sections are `counters`, `conditions`, `production`, `production.lines`, and `interval`. `uid` selects one collection definition. An Interval record owns its period and complete direct Outcome plan; create/replace/delete/order use the Interval UID. Production alone is a singleton. Missing optional sections return null or an empty index; unknown UIDs reject.

`edit_item_sections({ input: JSON.stringify({ itemUid, token, operations }) })` accepts 1–20 operations on one Item:

| Operation | Payload and meaning |
| --- | --- |
| `create` / `replace` | `{ operation, section, value }` for one collection definition. `value` is the complete canonical definition with its UID, or `{ uid, intervalMs, ...action }` for an Interval. Create appends an unused caller-supplied stable identity; replace requires the existing identity and retains its position. |
| `delete` | `{ operation: "delete", section, uid }` removes exactly one existing definition/reference; it does not cascade. |
| `order` | `{ operation: "order", section, uids }` supplies every current identity exactly once. It preserves definitions and rejects incomplete, duplicate or unknown identities. |
| `clear` | `{ operation: "clear", section: "production" | "interval" }` removes the existing capability and its owned recipes. An absent target rejects. |

Omitted sections and peer definitions are preserved. A `replace.value` replaces the **entire selected definition**: omitted optional fields are removed, and canonical defaults apply. Nested arrays/objects in that definition are complete values. Use `delete` or `clear` to remove collections or capabilities. Deleting the final optional collection entry leaves `[]`. Use ordinary `edit_item` to enable Production or intentionally replace/clear a whole top-level field.

Read/change one Initial Counter assignment without echoing its peers. Rename the catalogue identity through `edit_project`.

```js
const current = jsonDocument(await item_section_read({ itemUid, section: 'counters', uid: counterUid }));
const response = await edit_item_sections({ input: JSON.stringify({
  itemUid, token: current.token,
  operations: [{ operation: 'replace', section: 'counters', value: { ...current.value, initial: 3 } }]
}) });
if (response.isError) throw new Error('Counter edit failed');
const token = response.structuredContent.token;
```

Create a Condition and attach it to an existing Production in one commit. Caller-chosen new UIDs allow forward references; choose unused identities inside this Item and bind `requiredItemUid` from the project. Production UIDs still follow canonical project uniqueness.

```js
await edit_item_sections({ input: JSON.stringify({ itemUid, token, operations: [
  { operation: 'replace', section: 'production.lines', value: { ...production, available: 'condition:ready' } },
  { operation: 'create', section: 'conditions', value: {
    uid: 'condition:ready', title: 'Ready',
    root: { type: 'range', query: { selector: { type: 'item', itemUid: requiredItemUid }, distance: 'any' }, min: 1 }
  } }
] }) });
```

Operations build one final candidate. Action UI or activation requires exactly one Production recipe in the completed candidate. Use `edit_item` to change the interface or trigger when a recipe change requires it. A focused batch can update one Interval or remove a gate and its now-unused Condition. Final Item schemas, local references/deletion checks, Counter constraints and consumer capabilities remain authoritative. The repository checks the token under its existing lock and publishes once, followed by one Studio invalidation/Board reset and normal autosave. Invalid/stale input publishes nothing. Reads use accepted state, never an unsaved draft; a concurrent writer can overtake a receipt.

Success is readable text plus `structuredContent: { status: "success", token, itemUids, changes }`. Each `changes` row contains `operation`, `section`, and exact addressed `uids` in operation order (empty for singleton capability changes); deleted identities remain included. This describes accepted request targets, not a net-diff or full Item dump. Errors have no success receipt. See `urn:serakki:schema:mcp:item-section-mutation-receipt`. Use `edit_items` for a multi-Item change.

### Pattern cells

Hint: Pattern PatternRuleSchema cells dx dy neighbors offsets arrangement

Use `PatternRuleSchema` for `{ type: 'pattern', cells: [{ dx: -1, dy: 0, expect: { type: 'item', itemUid: expectedItemUid } }], not: false }`. Author one to eight filled neighboring cells: `dx` and `dy` are integers from -1 to 1, (0,0) is forbidden, and offsets must be unique. X increases right and Y increases down. Each `expect` is one Item/Group/Any selector or `'empty'`; omit unconstrained cells. Selectors describe the expected definition at that exact offset, never a collection to deliver or consume. All authored cells must match direct Board occupancy in the operation's pinned origin Space; an off-board or masked cell is empty; whole-Rule NOT reverses the final result. Optional `hint` explains why a selected Rule blocks the Condition.

Replace the owning Condition through `edit_item_sections`, retaining its other groups and Rules. Missing expected Items or missing Group UIDs reject publication. An exact Item expectation in another Item's Pattern blocks ordinary and Force deletion of that Item; edit those cells first. A Group expectation protects the Group catalogue identity from deletion; an existing Group may have no members. Repeating the same Item at several offsets is valid and retains separate graph/SQL source occurrences. Occupancy literals reference no Item. Inspect `RuleSchema` for the common fields and `PatternRuleSchema` for canonical cell validation.

## Item groups and selectors

Hint: groups GroupSchema SelectorSchema item_groups edit_project edit_items membership materials Apply Receive Any

Project `groups` is the global catalogue of `{uid,title}` definitions. Create and rename Groups through `edit_project` or **Game → Groups**. Group UIDs are stable; editable titles are trimmed nonempty names of at most 80 characters. Empty Groups remain valid catalogue entries. Each Item may have optional `groups: [groupUid]` with unique existing Group UIDs. Membership is stored only on Item definitions. Discover definitions through project JSON or SQL's `groups` table, and memberships through `item_groups`. An Item editor changes only its own membership; the Group editor saves member changes across Items in one revision-pinned config write. MCP membership edits use token-guarded Item writes, preserving unrelated memberships. Through MCP, create the catalogue Group with `edit_project`, then assign memberships with `edit_item` or `edit_items`. Studio’s Group editor owns a combined catalogue and membership write.

`SelectorSchema` accepts `{ type: 'item', itemUid: exactItemUid }`, `{ type: 'group', groupUid: exactGroupUid }` or explicit `{ type: 'any' }`. The same selector is available to ordinary presence/count/range Queries, Pattern cells, material inputs, Drop targeting and both Apply/Receive directions. Any matches a present Item in the consumer-selected population; it changes no reach, visibility, order, actionable or self-exclusion policy, and never matches an empty Pattern cell. Counter Rules and Outcomes use the exact Self participant and a catalogue `counterUid`, including with Group and Any selectors. Presence is an instance fact, not a prerequisite in Item initial equipment. Spawn/Replace results also require one exact Item UID. No selector accepts a list, group intersection, nesting or boolean expression.

Removing the final member does not delete the Group. Renaming changes only the catalogue title; memberships and selectors retain its UID. Studio Group deletion explicitly removes its memberships in the same atomic write and rejects while any selector references its UID. MCP catalogue-only deletion through `edit_project` requires removing Item memberships first. Groups are definition membership, not runtime identity merging. Existing distance, direct-Board material eligibility and deterministic allocation rules still apply. Separate Condition facts may be witnessed by different runtime Items.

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

Hint: item_section_read edit_item_sections ruleSets conditions embedded influences local owner UID

Start a small change with `item_section_read({ itemUid, section: "conditions", uid })`; omit `uid` to discover that section's definitions. It returns only `{ itemUid, revision, section, uid?, value }`. Inspect registered `RuleSchema`, `RuleSetSchema`, `ConditionSchema` and `InfluenceSchema` with `schema`, then use `edit_item_sections` to change one local definition and its uses together; replace `counters` or `production.lines` records to edit their embedded Influences. Peers stay without being read or resubmitted. These are Item-local catalogs; `edit_project` does not author them and there are no global logic catalogs. Full `item_read` and whole-array patches remain available for broad work.

Anonymous Rules combine with AND inside a named RuleSet. A named Condition embeds complete RuleSets with OR; each group has independent whole-group NOT after primitive NOT and AND. There is no Item/Space root RuleSet catalogue. Group UIDs are unique across the owner's Conditions, preserving existing Graph and hint identity. An Influence references a Condition on that same Item. Every gate resolves on its owning Item. Influence objects live inside one Production row or Counter, with UIDs local to that exact consumer; equal UIDs elsewhere are unrelated. Each Rule has one optional `hint` explaining a blocking requirement; primitive/group NOT uses that same authored hint. Rule queries may reference other Items. Missing local references reject before publication. A RuleSet on another Item blocks deletion of its queried Item, including Force; remove that authored Rule reference first. An Item's own logic is removed with it and does not block its deletion. Production consumes duration multipliers or signed millisecond adjustments; Counters consume bound multipliers/adjustments. Each consumer validates compatible change types.

## Focused Item sections and atomic bindings

Hint: item_section_read edit_item_sections Counter RuleSet Condition Influence Reaction Production Interval Lifetime Default bind-line atomic batch ordering clear preserve

Read `urn:serakki:schema:mcp:edit-item-sections-input` through `schema` before writing. Both tools require exact `itemUid`; equal Counter/Logic UIDs on different Items are independent. Read sections are `counters`, `conditions`, `reactions`, `production`, `production.lines`, `interval`, `interval.lines`, `lifetime`, `lifetime.lines`. A missing optional section returns `value: null`; a requested unknown UID fails. On collections, `uid` selects one definition, including a Production's own UID. Timer pool entries use their local `lineUid` as identity. Singleton capabilities do not accept `uid`. Standalone Lines retain `item_lines`/`item_line_json` and their existing write tools.

`edit_item_sections({ input: JSON.stringify({ itemUid, revision, operations }) })` accepts 1–20 operations on one Item:

| Operation | Payload and meaning |
| --- | --- |
| `create` / `replace` | `{ operation, section, value }` for one collection definition. `value` is the complete canonical definition with its UID, or `{ lineUid, weight }` for a timer pool. Create appends an unused caller-supplied stable identity; replace requires the existing identity and retains its position. |
| `delete` | `{ operation: "delete", section, uid }` removes exactly one existing definition/reference; it does not cascade. |
| `order` | `{ operation: "order", section, uids }` supplies every current identity exactly once. It preserves definitions and rejects incomplete, duplicate or unknown identities. |
| `configure` | `{ operation: "configure", section: "production", maxQueueSize }`, or `section: "interval", intervalMs`, or `section: "lifetime", durationMs`. Changes only that scalar and preserves the pool; an absent capability is created with an empty pool. Configure it before adding its first reference in the same batch. |
| `clear` | `{ operation: "clear", section: "production" | "interval" | "lifetime" }` removes the existing capability and its bindings, preserving standalone Lines. An absent target rejects. |
| `bind-line` | `{ operation: "bind-line", lineUid, available: conditionUid | null }` changes an existing Line's availability; `null` clears it. Omitted bindings, inputs and Outcomes stay exactly as authored. |

Omitted sections and peer definitions are preserved. A `replace.value` replaces the **entire selected definition**: omitted optional fields are removed, and canonical defaults apply (for example Production `default` becomes false when omitted). Nested arrays/objects in that definition are complete values. Outside `bind-line.available`, `null` is not a field patch here; use `delete`/`clear` for explicit removal. Deleting the final optional collection entry leaves `[]`. Use ordinary `edit_item` when intentionally replacing/clearing a whole top-level field.

Read/change one Counter without echoing its peers:

```js
const current = jsonDocument(await item_section_read({ itemUid, section: 'counters', uid: counterUid }));
const response = await edit_item_sections({ input: JSON.stringify({
  itemUid, revision: current.revision,
  operations: [{ operation: 'replace', section: 'counters', value: { ...current.value, title: 'Energy' } }]
}) });
if (response.isError) throw new Error('Counter edit failed');
const revision = response.structuredContent.revision;
```

Create a Condition and its RuleSet and attach an existing Line in one commit. Caller-chosen new UIDs allow forward references; choose unused identities inside this Item and bind `requiredItemUid` from the project. Production UIDs still follow canonical project uniqueness.

```js
await edit_item_sections({ input: JSON.stringify({ itemUid, revision, operations: [
  { operation: 'bind-line', lineUid, available: 'condition:ready' },
  { operation: 'create', section: 'conditions', value: {
    uid: 'condition:ready', title: 'Ready', ruleSets: [{
      uid: 'ruleset:ready', title: 'Ready', not: false,
      rules: [{ type: 'range', query: { selector: { type: 'item', itemUid: requiredItemUid }, distance: 'any' }, min: 1, not: false }]
    }]
  } }
] }) });
```

Operations build one final candidate; intermediate dangling references and temporary duplicate Defaults are not published or semantically validated. Transfer Default by replacing its old and new Production rows in the same batch; update one timer reference without resending its pool; remove an embedded Influence and its now-unused Condition in one batch. Final Item schemas, local references/deletion checks, Counter constraints and consumer capabilities remain authoritative. The repository rechecks revision under its existing lock and publishes once, followed by one Studio invalidation/Board reset and normal autosave. Invalid/stale input publishes nothing. Reads use accepted state, never an unsaved draft; a concurrent writer can overtake a receipt.

Success is readable text plus `structuredContent: { status: "success", revision, itemUids, changes }`. Each `changes` row contains `operation`, `section`, and exact addressed `uids` in operation order (empty for singleton capability changes); deleted identities remain included. This describes accepted request targets, not a net-diff or full Item dump. Errors have no success receipt. See `urn:serakki:schema:mcp:item-section-mutation-receipt`. For a multi-Item change or simultaneous creation/removal of standalone Line definitions and their consumers, keep using the existing broad `edit_items` candidate workflow; focused Line tools are unchanged.

### Pattern cells

Hint: Pattern PatternRuleSchema cells dx dy neighbors offsets arrangement

Use `PatternRuleSchema` for `{ type: 'pattern', cells: [{ dx: -1, dy: 0, expect: { type: 'item', itemUid: expectedItemUid } }], not: false }`. Author one to eight filled neighboring cells: `dx` and `dy` are integers from -1 to 1, (0,0) is forbidden, and offsets must be unique. X increases right and Y increases down. Each `expect` is one Item/Group/Any selector, `'empty'` or `'occupied'`; omit unconstrained cells. Selectors describe the expected definition at that exact offset, never a collection to deliver or consume. All authored cells must match direct Board occupancy in the operation's pinned origin Space; an off-board or masked cell is empty; whole-Rule NOT reverses the final result. Optional `hint` explains why a selected Rule blocks the Condition.

Replace the owning Condition through `edit_item_sections`, retaining its other groups and Rules. Missing expected Items or empty referenced Groups reject publication. An exact Item expectation in another Item's Pattern blocks ordinary and Force deletion of that Item; edit those cells first. A Group expectation blocks removal of its final member, while retaining another member permits deletion. Repeating the same Item at several offsets is valid and retains separate graph/SQL source occurrences. Occupancy literals reference no Item. Inspect `RuleSchema` for the common fields and `PatternRuleSchema` for canonical cell validation.

## Item groups and selectors

Hint: groups GroupNameSchema SelectorSchema item_groups edit_items membership materials Apply Receive Any

Each Item may have optional `groups: ['Colored Orbs', 'Glass']`. Names are trimmed, nonempty, case-sensitive strings of at most 80 characters, unique within that Item. Current memberships are the complete source of the project group list; there is no group UID or separate mutable catalog. Discover membership through Item JSON or `sql_schema` and `item_groups`. Read complete Items before replacing their group arrays, preserve unrelated memberships, and use ordinary revision-guarded `edit_item` or `edit_items`.

`SelectorSchema` accepts `{ type: 'item', itemUid: exactItemUid }`, `{ type: 'group', group: 'Colored Orbs' }` or explicit `{ type: 'any' }`. The same selector is available to ordinary presence/count/range Queries, Pattern cells, material inputs, Drop targeting and both Apply/Receive directions. Any matches a present Item in the consumer-selected population; it changes no reach, held-material, visibility, order, actionable or self-exclusion policy, and never matches an empty Pattern cell. Counter queries still select one exact Item because `counterUid` belongs to that definition. Spawn/Replace results also require one exact Item UID. No selector accepts a list, group intersection, nesting or boolean expression.

Removing the final member of a referenced group rejects canonical publication. A coordinated rename must update all memberships and references together through one `edit_items` batch at the current revision; changing one string has no implicit cascade. Groups are definition membership, not runtime identity merging. Existing distance, direct-Board material eligibility and deterministic allocation rules still apply. Separate Condition facts may be witnessed by different runtime Items.

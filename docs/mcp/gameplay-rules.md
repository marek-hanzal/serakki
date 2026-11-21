# Rules and Conditions

## Conditions

Hint: Item Query, Available, Visible, Line Selection

- A Condition `{ uid, title, root }` belongs to one Item. `root` is a Rule or a group `{ type: "group", uid, title, operator: "and" | "or", not?, children }`.
- Every Rule accepts `not` and an English `hint`. When a Condition blocks, the player sees the first relevant hint in authored order.
- Gates referencing Conditions: recipe `available` / `runWhile` / `visible`, Interval `available`, weighted-set `available`, any Outcome's `available`, Apply/Receive branch `available`, and Artwork `alternatives`.
- Weighted-set `available` filters before the weighted draw; an Outcome's `available` is checked after its roll succeeds and a failure discards it without rerolling.
- All Conditions in one operation read the same pinned snapshot from before its effects.
- Only add a gate for a real requirement; an omitted gate always passes.

## Item count Rules and distances

Hint: range query distance near close far spaces exists count

- `{ type: "range", query: { selector, distance }, min?, max? }` counts matching live instances. At least one bound; both are non-negative integers.
- Exists = `min: 1`; exact count = equal `min` and `max`; none = `max: 0`.
- Distances are Chebyshev steps (diagonals count 1) on the owner's Board:
  - `self` — own cell only; `close` — 1; `near-close` — 1–2; `near` — exactly 2; `far` — any distance except own cell; `any` — whole Board including own cell.
  - `spaces` (Rules only) — every initialized Space and Inventory, including the querying Item.
- Busy Items count. A consumed Item no longer counts for later operations.
- A Group selector matches any member definition; Any matches every present Item.
- There is no global instance cap. To limit how many of something exist, gate its recipe with `max` on a `range` Rule (`spaces` for world-wide). Rules observe; they reserve nothing.

## Counter Rules

Hint: Counter Rule has-counter compare Self value

- `{ type: "counter", counterUid, min?, max?, minInclusive?, maxInclusive? }` compares the Counter on Self (inclusive by default).
- `{ type: "has-counter", counterUid }` tests whether Self has that Counter at all.
- If any Counter a Condition reads numerically is missing on Self, the whole Condition is false.
- Counter values are clamped to each instance's own bounds; a change to a missing Counter does nothing.

## Pattern cells

Hint: Pattern PatternRuleSchema cells dx dy neighbors offsets arrangement

```js
{ type: 'pattern', cells: [{ dx: -1, dy: 0, expect: { type: 'item', itemUid: expectedItemUid } }], not: false }
```

- 1–8 unique neighbor offsets; `dx`/`dy` in -1..1, never (0,0); X right, Y down.
- `expect` is a selector or `'empty'`. Omitted cells are unconstrained; all listed cells must match.
- Off-Board and disabled cells count as `'empty'` and fail any selector.
- No distance, rotation or mirror search: author each orientation separately.
- An exact Item expectation blocks deleting that Item, even with force; a Group expectation protects the Group.

## Space, time and Atmosphere Rules

Hint: in-space time atmosphere-phase phase night day origin

- `{ type: "in-space", spaceUid }` — the operation happens in an instance of that Space definition (global or Inventory).
- `{ type: "time", min: 79200000, max: 21600000 }` matches from 22:00 until 06:00, exclusive. Endpoints use game milliseconds. The range crosses midnight when `min > max` and is empty when they are equal.
- `{ type: "atmosphere-phase", space: { type: "origin" }, atmosphereUid, phaseUid? }` — the operation's Space currently uses that Atmosphere; with `phaseUid`, also that daily phase (from its start until the next phase's start). `space: { type: "space", spaceUid }` checks an already initialized global Space instead and is false otherwise.
- An Atmosphere change counts immediately, even mid-transition.
- Rules never read light levels. To need a lamp, query a lit lamp Item state; for outdoor light use time or Atmosphere phase.

## Allow a recipe near a bright or dim lamp

Hint: OR group lamp condition example

```js
const lampCondition = {
  uid: lampConditionUid, title: 'Enough lamplight',
  root: {
    type: 'group', uid: lampGroupUid, title: '', operator: 'or',
    children: [
      { type: 'range', query: { selector: { type: 'item', itemUid: brightLampUid }, distance: 'near-close' }, min: 1 },
      { type: 'range', query: { selector: { type: 'item', itemUid: dimLampUid }, distance: 'close' }, min: 1 }
    ]
  }
};
```

Create it in the Item's `conditions` and set the recipe's `available` to `lampConditionUid` in the same `edit_item_sections` batch (`authoring-logic`).

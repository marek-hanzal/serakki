# Rules, Conditions and Influences

## Rules

Hint: Item Query, Available, Visible, Line Selection

The editor offers Item exists, Exact item count and Item count range. All three write the canonical `range` Rule: Exists is `min: 1` without a maximum, exact count has equal `min`/`max`, and a general range has either or both bounds. A count range requires at least one of optional `min` and `max`; an omitted bound is unbounded (`min: 2` means ≥2, `max: 10` means ≤10). Both bounds must be nonnegative integers, with `max >= min` when both are present. Material input `quantity` is one exact positive integer; Item outcome quantities require both positive bounds. Board query distances use Chebyshev steps (diagonals count) within the owner's Space: `any` includes the whole Space and its own cell, `self` is its cell, `close` one step, `near-close` one or two, `near` exactly two, and `far` any positive distance excluding Self. Rule-only `ConditionQuerySchema` additionally accepts `distance: "spaces"`, displayed as Spaces: all matching live identities across every Space, including item-owned Inventories and the querying item. Material inputs use Board-only `QuerySchema` and reject `spaces`; Move distances remain Board-local.

Conditions count each matching live Board identity once at its actual location, including busy Items. Successful consumption destroys identities and Inventories for later operation snapshots. Start Conditions keep the pre-start view, as do immediate consumers’ pinned Outcome gates. `spaces` sees all initialized Boards, including Inventory rooms; Board distances remain local. `any` includes the origin, while `far` excludes that cell. Material planning separately excludes its exact consumer and busy producers.

An ordinary Query selects one exact Item or one named Group: `{ selector: { type: 'group', group: 'Colored Orbs' }, distance: 'near-close' }` matches runtime identities whose definitions contain that exact group name. Every identity counts once. Membership changes neither the physical population rules, direct-Board material eligibility, allocation order or availability to consume. Separate exists facts for groups A and B may have different witnesses; they do not require one instance in both. Counter Query targets remain exact-Item because each Counter UID is local to one definition. Group selection never chooses which definition a Spawn/Replace result creates.

A Pattern Rule checks an exact neighboring arrangement: `{ type: 'pattern', cells: [{ dx: -1, dy: 0, expect: { type: 'item', itemUid: expectedItemUid } }], not: false }`. Each of its one to eight unique offsets expects an Item/Group selector, `'empty'` or `'occupied'`; offsets are integers -1..1 excluding (0,0), with X right and Y down. Authored cells combine with AND and omitted cells impose no constraint. Pattern reads direct Board occupants in the pinned origin Space: all living Items occupy their own cells. An off-board or masked cell matches `empty`; it fails `occupied` and Item/Group expectations. A playable empty cell matches only `empty`, and an occupied cell matches `occupied` or its matching Item/Group selector. It has no distance, rotation or reflection search. Whole-Rule NOT and hints apply once to that combined result.

Lines have one optional `available` Condition UID; it must pass for the Line to run. Each Production also has one optional `visible` Condition UID controlling presentation. Omission means unrestricted availability or visibility. There are no boolean gate flags or inline Line Rules. Availability can affect new Production work and work already running; hiding a Production only changes its presentation.

A named Condition stores a root Rule or an ordered group of Rules and groups. AND needs all children, OR needs any child, and NOT reverses the result of the Rule or group it is set on. Each Rule can carry an English blocking hint. The engine selects the first relevant blocking hint in authored order.

Light color is `{ type: "light-color", color: "#0000FF", tolerance: 0.02, not: false }` in an Item-local Condition. It needs a physical origin, never an Item query. It compares canonical ambient + local total linear RGB with the HEX target decoded using the Engine's existing power 2.2. Divide each vector by its largest channel (zero remains zero), then accept Euclidean distance <= tolerance. Radius is finite 0..sqrt(3) in normalized linear RGB units, not an intensity percentage. Studio and summaries show color points (1000 × radius): an author enters 15 for stored/MCP tolerance 0.015. Keep the canonical radius in JSON and MCP writes. #141EDC is about 0.0135 from blue and passes 0.02; red is sqrt(2) away and fails. No HDR clipping or brightness gate: weak and strong proportional colors match equally; nonzero gray matches white. Darkness is black, distance 1 from blue and sqrt(3) from white. Combine illumination as another normal Rule if brightness matters. Sources/time/Atmosphere read the pinned Runtime and exact physical origin, including unseen/owned Spaces. Graph and SQL preserve the Condition JSON without inventing an Item-reference edge or evaluating the color.

In Space is `{ type: "in-space", spaceUid: selectedSpaceUid, not: false }` in an Item-owned Condition. Space-owned Reaction/Interval/Lifetime logic rejects this Rule because the executing definition is already known. Engine commit/hydration and consumer entry enforce supported context with typed RuntimeInvalidError diagnostics, including exact definition paths, rather than false/unavailable fallback. Select one named definition: all global and Item-bound instances using that active definition match. Binding to an Item does not imply a storage role. The caller's physical origin and canonical instance mapping supply the fact, independently of the viewed room and without Self or an Item query. A pre-effect `contextRuntime`, when supplied, owns the active definition just as it owns origin geometry; reset may preserve the instance key while changing that definition. Missing context or definition is an error. Ordinary NOT, hints and AND/OR apply; moving Production uses its normal live pause/resume. Space usage/deletion includes the exact Rule reference; Graph exposes `rule-space` as a definition reference without runtime evaluation or an Item dependency. Do not add an Inventory yes/no predicate.

Time of day range is `{ type: "time", min: 1320, max: 360, not: false }` for 22:00 through 06:00. Bounds are inclusive game minutes. If `min` is later than `max`, the interval crosses midnight. Equal bounds match that exact time. Item and Space Conditions evaluate the range against their operation’s pinned world clock. Use the same range when the operation moves between Spaces with different Atmospheres.

Atmosphere point is `{ type: "atmosphere-point", space: { type: "origin" }, atmosphereUid, pointUid, not: false }`. Select the exact point UID within the Atmosphere. Origin reads the operation’s physical room, including an Item-owned Inventory. Use `space: { type: "space", spaceUid }` for that named Space’s global instance. The Rule requires the selected Atmosphere to be settled in the resolved Space and the point to be fully established at the pinned game time. Incoming blends and transitions between Atmospheres supply no active point. Use ordinary NOT and hints.

For an ordinary recipe, omit the Line's `available` and the Production's `visible`. Add a local Condition reference only when a real requirement is needed. Saving a Condition changes its uses on that Item; a matching UID on another Item remains independent.

Production `runtimeMs` holds a `ModValue` with `base` and optional ordered `influences`. Influence UIDs are unique within the value and each Condition resolves on its Item. Active multipliers scale the base in order, then signed whole-millisecond adjustments are added. The result rounds to the nearest millisecond, clamps at zero and admits no new Job when unrepresentable. Accepted work captures duration at start. Later Influence changes affect future starts, while live Line availability still controls current progress. Counter `min` and `max` are fixed plain numbers in hundredths, never Influences. Counter state in Runtime and saves retains only `{ value }`; explicit Counter Outcomes saturate at definition bounds, while inputs must pay their complete cost and leave the value at or above the fixed minimum. No implicit Counter phase follows Reactions.

To allow a Line when a bright or dim lamp exists, bind a Condition with one OR group to the Production's `available` field.

```js
const lampCondition = {
  uid: lampConditionUid, title: 'Enough lamplight',
  root: {
    type: 'group', uid: lampGroupUid, title: '', operator: 'or',
    children: [
      { type: 'range', query: brightLampQuery, min: 1 },
      { type: 'range', query: dimLampQuery, min: 1 }
    ]
  }
};
```

Save the Condition on the Item and set the Production's `available` to `lampConditionUid`. Omit `visible` for unrestricted presentation.

Outcome sets and individual Outcomes may reference one optional `available` Condition UID. Set availability runs before weighted selection; leaf availability runs after the roll succeeds. A rejected leaf is discarded without rerolling. Omission means available without evaluating a Condition. Referenced Conditions use the operation's pinned Runtime and captured origin. Lifetime and Interval have no inline rules or enable flags; their candidate Lines carry availability.

Item definitions have no global instance cap. To limit a building's creation, gate its production Line with an Item-count `range` query over the intended reach. Use `spaces` for presence across all Spaces and Inventories, or a Board distance for a local condition. The rule observes live identities; it does not reserve future outcomes.

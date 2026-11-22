# Apply and Receive

## Apply / Receive

Hint: Apply, Receive, Item, Group, Any, Dragged Item, Target Item, direct Outcomes, Rolls, Drop Self

- Item `interactions[]` holds ordered rules `{ uid, on: "apply" | "receive", selector, dragged?, receiver? }`.
- **Apply** lives on the dragged Item; its selector picks the target. **Receive** lives on the target; its selector picks the incoming Item.
- Resolution: the first matching Apply on the dragged Item wins, otherwise the first matching Receive on the target. **Apply Any shadows every Receive.**
- A selected rule that rejects ends the attempt; no other rule or swap is tried. With no matching rule the game's normal drop behavior applies.
- `dragged` and `receiver` are branches: an Outcome plan plus optional `available`. Self in `dragged` is the dragged instance; Self in `receiver` is the target instance. An omitted branch does nothing.
- Conditions are on the rule's own Item but evaluate Counter and Production facts on that branch's participant.
- A false branch `available` rejects the whole interaction.
- Order: Apply runs dragged then receiver; Receive runs receiver then dragged. Both branches commit together or roll back together.
- Placement from either branch anchors at the target's cell.

## Common interaction effects

Hint: charge cost Counter Remove Replace Drop Self consume tool transport

- Consume the dragged Item: `Remove` in `dragged`.
- Turn the target into something else: `Replace` in `receiver` (fresh identity in the same cell).
- Keep a reusable tool: leave its branch empty.
- Charge a cost: require enough of a Self Counter in the branch's `available`, and add `{ type: "counter", counterUid, delta: -1 }`. Put it in a 100% roll or plain sequence so a failed chance roll still pays.
- Transport the incoming Item: `Drop Self` with an explicit destination in `dragged` (`gameplay-spaces`). Player navigation is a separate Space Outcome.

## Wash a tool while replacing its receiver

Hint: wash brush Apply Replace Remove example

Schemas: `InteractionSchema`, `InteractionBranchSchema`, `ReplaceOutcomeSchema`, `ItemOutcomeSchema`. Add it to the dirty brush with an `edit_items` `create` edit at `interactions`, which keeps its other rules.

```js
const washBrush = {
  uid: washBrushInteractionUid,
  on: 'apply',
  selector: { type: 'item', itemUid: waterUid },
  dragged: { type: 'sequence', outcome: [{ type: 'remove' }] },
  receiver: { type: 'sequence', outcome: [
    { type: 'replace', itemUid: dirtyWaterUid },
    { type: 'item', subject: 'item', itemUid: cleanBrushUid, quantity: { min: 1, max: 1 }, placement: 'drop' }
  ] }
};
```

- The dirty brush is removed, Water becomes Dirty Water in place, and a new clean brush drops near the target.
- The new brush needs a free cell; otherwise the whole interaction rolls back.
- Dragging Water onto the brush is a different direction and needs its own rule.

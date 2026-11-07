# Apply and Receive

## Apply / Receive

Hint: Apply, Receive, Item, Group, Any, Dragged Item, Target Item, weighted Lines, Drop Self

Item `interactions` contains ordered `{ uid, on: "apply" | "receive", selector, available?, dragged?, receiver? }` rules. Apply belongs to the dragged Item and selects the target; Receive belongs to the target and selects the incoming Item. Both use the same explicit Item / Group / Any selector. First matching Apply precedes first matching Receive; **Apply Any shadows all Receive rules**. Multiple rules in either direction retain authored order. A selected rejection ends that attempt. When neither rule matches, the caller keeps its own policy. The `receiver` branch is the target participant in both modes, and the author owns the local Conditions.

Each branch owns complete Line records with selection weight and optional availability on each record. Dragged Self is the incoming Item; Target Self is the receiver. Conditions and their nested Rules remain local to the author, but Self Counter UIDs resolve on each actual participant definition. Canonical validation checks every consuming use and every Group member. Each branch's Condition origin is its own captured physical cell. Both observe one pinned world; placement separately anchors at the captured Target location.

An absent branch succeeds neutrally; a configured branch without a ready Line rejects. In fixed owner-first order (Apply: Dragged then Target; Receive: Target then Dragged), ordinary immediate-Line readiness and weighted selection claim complete disjoint input plans. The other branch sees those claims; there is no backtracking or reroll. All Counter costs are paid before Material cleanup, then Outcomes apply in that same order. Material inputs consume selected identities; reusable tools use ordinary Available Conditions. Chance with no results can be paid success. Both branches, placement, cleanup, facts and validation commit atomically, with no Job, delivery or waiting activation. Destruction or definition replacement of a mandatory later Self rejects the whole attempt.

Apply/Receive has no hidden Keep/Use/Consume or target mutation. Put Remove, Replace, Move or Drop in the relevant Line. For tool use, leave Dragged unconfigured unless explicit Self relocation is needed; Apply always runs Dragged before Target. For source consumption, run Dragged Remove first. Without an explicit move, surviving identities stay in their original cells. Drop Self preserves identity and state; receiver transport is an incoming-branch Drop Self with an explicit global, previous or receiver-owned Inventory destination. Transport does not navigate the player.

## Compound recipe

These JavaScript fragments are authored values. Bind symbolic UIDs from current project reads, inspect each named schema, and apply them through Item tools using the current authoring token. Read `knowledge({ topic: "authoring-items" })` for saved write recipes. Preserve peer definitions and bindings.

## Wash a tool while replacing its receiver

Schemas: `InteractionSchema`, `LineSchema`, `ReplaceOutcomeSchema`, `ItemOutcomeSchema`. Append the binding with both embedded Lines to the dirty brush, retaining its existing rules and using fresh Line UIDs.

```js
const removeBrush = {
  uid: removeBrushLineUid, title: 'Spend dirty brush', input: [],
  outcome: { type: 'sequence', outcome: [
    { type: 'remove' }
  ] }
};
const washAtWater = {
  uid: washAtWaterLineUid, title: 'Wash brush', input: [],
  outcome: { type: 'sequence', outcome: [
    { type: 'replace', itemUid: dirtyWaterUid },
    { type: 'item', subject: 'item', itemUid: cleanBrushUid, quantity: { min: 1, max: 1 }, placement: 'drop' }
  ] }
};
const washBrush = {
  uid: washBrushInteractionUid, on: 'apply',
  selector: { type: 'item', itemUid: waterUid },
  dragged: [{ ...removeBrush, weight: 1 }],
  receiver: [{ ...washAtWater, weight: 1 }]
};
```

**Pitfall:** Dragged Remove spends the brush; Target Replace retires Water and creates a fresh identity at its exact cell. The clean brush is a new identity around the captured receiver and needs capacity. Reverse dragging requires its own source binding. For a surviving tool, omit its Dragged branch unless an explicit Self relocation is needed; Apply always runs Dragged before Target.

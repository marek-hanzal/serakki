# Apply and Receive

## Apply / Receive

Hint: Apply, Receive, Item, Group, Any, Dragged Item, Target Item, direct Outcomes, Rolls, Drop Self

Item `interactions` contains ordered `{ uid, on: "apply" | "receive", selector, dragged?, receiver? }` rules. Apply belongs to the dragged Item and selects the target. Receive belongs to the target and selects the incoming Item. Both use the explicit Item / Group / Any selector. First matching Apply precedes Receive, and **Apply Any shadows Receive**. A selected rejection ends that attempt. With no matching rule, the caller owns its ordinary fallback policy.

Each configured participant directly owns an `InteractionBranchSchema` composing the shared `OutcomePlanSchema` with optional participant-local `available`. Dragged Self is the incoming Item. Target Self is the receiver. Conditions belong to the rule's author and resolve Self Counter and Production references against the actual participant. Own Counters remain available with all selectors: Apply Dragged and Receive Target. Counterparty Counter Outcomes and Counter-bearing Condition uses require an explicit Item selector: Apply Target and Receive Dragged. Shared UIDs and singleton Groups grant no counterparty access. Canonical validation checks every actual Condition use and permitted local reference; unrelated Conditions remain valid. Each branch evaluates availability at its captured physical cell. Both plans resolve against the same pinned world before mutation. Placement anchors at the captured Target cell.

A branch's Available uses its participant and rejects the whole interaction when false. Apply applies Dragged then Target. Receive applies Target then Dragged. Both branches, nested effects and publication form one atomic attempt. A later blocked result rolls back earlier changes. Destruction or replacement of a mandatory later participant rejects the attempt.

For a charge or Life cost, require a sufficient Self Counter in the participant's Available Condition and add a negative Counter Outcome. Put that change in a guaranteed group when a missed Chance roll should still pay it. A 100% roll uses no random draw. A blocked attempt rolls back the charge along with the result.

Put Remove, Replace, Move or Drop directly in the participant's plan. An absent branch is neutral. Source consumption uses Dragged Remove. Drop Self preserves the exact identity and its state. Receiver transport uses an incoming-branch Drop Self with an explicit global, Previous or target-owned Inventory destination. The player's navigation belongs to an explicit Space Outcome.

## Compound interaction

These JavaScript fragments are authored values. Bind symbolic UIDs from current project reads, inspect each named schema, and apply them through Item tools using the current authoring token. Read `knowledge({ topic: "authoring-items" })` for saved write recipes. Preserve peer definitions and bindings.

## Wash a tool while replacing its receiver

Schemas `InteractionSchema`, `InteractionBranchSchema`, `OutcomePlanSchema`, `ReplaceOutcomeSchema`, `ItemOutcomeSchema`. Append this binding to the dirty brush while retaining its existing rules.

```js
const washBrush = {
  uid: washBrushInteractionUid,
  on: 'apply',
  selector: { type: 'item', itemUid: waterUid },
  dragged: {
    type: 'sequence',
    outcome: [
      { type: 'remove' }
    ]
  },
  receiver: {
    type: 'sequence',
    outcome: [
      { type: 'replace', itemUid: dirtyWaterUid },
      { type: 'item', subject: 'item', itemUid: cleanBrushUid, quantity: { min: 1, max: 1 }, placement: 'drop' }
    ]
  }
};
```

Dragged Remove spends the brush. Target Replace retires Water and creates a fresh identity in its exact cell. The clean brush is a new identity placed around the captured receiver and needs capacity. A blocked placement restores both original participants. Reverse dragging requires its own source binding.

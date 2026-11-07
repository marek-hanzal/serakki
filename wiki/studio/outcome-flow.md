# Outcome order and rollback

**Outcomes apply in order. A blocking result undoes the entire attempt, including earlier rolls and nested interactions.** The trigger decides whether to wait, skip, or reject.

**Rollback** means those attempted changes are not committed. It does not automatically refund earlier accepted work or reverse elapsed time.

## Choose results before applying them

1. **Direct outcomes** use their ordered list immediately. **Rolls** first check their optional Available Condition. **Weighted sets** check each alternative’s optional Available Condition and choose one eligible set by Set weight.
2. Direct outcomes need no Chance check. For Rolls, resolve groups in authored order; each Chance is shared by its whole group. **100%** passes without a random draw; separate rolls are independent.
3. Check each result’s optional **Available** Condition, resolve admitted quantities and targets, then apply all resolved results in order. An unset Available field requires no Condition evaluation.

All selected results resolve before the first change. A targeted Drop into a global Space absent at that point selects its target after initializing the room when applied. An unavailable set, failed Chance, or disabled result does not select a replacement or reroll. A 100% roll still needs enough room for placement.

## Fixed facts, ordered changes

| Stays fixed for this attempt | Reads the changes made so far |
| --- | --- |
| Outcome Conditions, Order recipient requirements and duration Influence Conditions, chance decisions, quantities, and query-selected identities | Free cells, actual Counter balances, queue capacity, and whether captured Items still exist |
| Captured Condition origins and ordinary Drop anchors | Move’s current Self cell, Board and route; application of prepared pool Locks |

The [first-use remote Drop](movement.md#first-use-of-a-remote-space) is the target-selection exception: it uses the real room after initialization, including earlier results there. Existing-room and local targets stay fixed.

For example, **Time → Midnight** does not make a later Night-gated Outcome become eligible in the same table. Use a Reaction to observe the resulting state.

Counter changes still accumulate in order and clip after each change. At Health **2**, with Minimum **0**, **Subtract 5 → Add 2** leaves **2**; **Add 2 → Subtract 5** leaves **0**.

Nested Apply / Receive rules keep the outer attempt’s query population and facts. Their exact Self and physical context can still be the actual newly placed Item; a new Item does not suddenly join earlier query results.

## A skipped result is different from a block

| Situation | Result |
| --- | --- |
| Chance misses, a result is disabled, or no set is eligible | Accepted with no result from that selection. |
| Move has no legal step/contact, or Self is held | Blocks the attempt. |
| Self was retired by an earlier Remove or Replace | Later Self results do nothing; they do not affect the replacement. |
| Previous Space navigation has no history | Accepted without travel. |
| Transport to Previous Space has no history | Blocks the attempt. |
| Required placement cannot fit, selected Apply / Receive rejects, or nobody accepts an Order | Blocks the attempt. |

> **A valid no-op can spend Inputs.** It can also finish a Reaction’s activation. If the action should wait for a requirement, put that requirement on the Production’s Available, the weighted Line reference’s Available, or the Reaction’s Condition instead of only gating its results.

Missing authored references are configuration errors, not an invitation to try another random alternative.

## What happens after a block?

| Caller | What remains and what happens next |
| --- | --- |
| **Manual Apply / Receive** | Undo the whole interaction and its immediate payments. The player can retry. |
| **Reaction** | Undo the attempt and keep waiting while its Condition is true. False rearms it. |
| **Interval** | Undo the attempt, consume this pulse, and try a new attempt at the next pulse. |
| **Lifetime** | Undo the attempt and consume the single event. No automatic retry or removal. |
| **Production completion** | Undo the output attempt, keep the ready Job, and retry its output later. |

Space timers and Reactions also roll back their immediate material and Counter payments. Consumed timer events and elapsed simulation time are not an input refund.

All Lock changes roll back with a failed attempt, including releasing an existing Lock after a true Unlock Condition. No ready Line, a blocked result or a later Apply / Receive branch failure restores the original selection. Both branches commit their inputs, Outcomes and Lock changes together on success or no-op. See [Line selection](outcomes.md#keep-a-line-selected) and [Movement](movement.md).

## Production already paid at start

A refused start keeps its queued request and pays nothing; all attempted input changes are undone. Successful start permanently spends Consume ingredients, including their belongings and Inventories, and pays Counter costs. Tools stay on the Board and use ordinary live Available Conditions; no identity is held for work. A blocked completion does **not** undo the start or charge again. It keeps the same ready Job, captured duration and earned work with no automatic output timeout.

This also applies to **zero-duration Production**: it can start, pay, and remain as a ready Job at **0** when output is blocked. Cancelling started work does not refund consumed materials or Counter payments; returning reservations can itself fail if they cannot fit.

## Repeated randomness and cycles

Unchanged Production retries retain their random choices, as does a waiting Reaction activation. Changing eligibility can change the next resolved attempt. Interval’s next pulse is a fresh attempt. Repeated blocked retries are not free rerolls.

Move and targeted Drop Apply / Receive rules share a limit of **128 interactions** within one Outcome table, including nested work. At that limit, further Moves are skipped and spawned Items keep their placement without another Apply / Receive; other results continue.

A runaway Reaction cascade has a different policy: its entire Reaction phase rolls back and its entry activations stay faulted until observed false. Earlier simulation phases are outside that rollback.

[Manual Apply / Receive rules](interactions.md) · [Movement](movement.md) · [Item lifecycle](item-lifecycle.md) · [Orders](orders.md)

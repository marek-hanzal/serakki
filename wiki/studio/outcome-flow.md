# Outcome order and rollback

**[Outcomes](../glossary.md#outcome) apply in order. A blocking result undoes the entire attempt, including earlier rolls and nested interactions.** The trigger decides whether to wait, skip, or reject.

**Rollback** means those attempted changes are not committed. It does not automatically refund earlier accepted work or reverse elapsed time.

## Choose results before applying them

1. After the action's requirements pass, **[Direct outcomes](../glossary.md#direct-outcomes)** use their ordered list. **[Rolls](../glossary.md#roll-and-chance)** use their shared Chance checks. **[Weighted sets](../glossary.md#weighted-sets)** check each alternative’s optional [Available](../glossary.md#available) [Condition](../glossary.md#condition) and choose one eligible set by Set weight.
2. Direct outcomes need no Chance check. For Rolls, resolve groups in authored order; each Chance is shared by its whole group. **100%** passes without a random draw; separate rolls are independent.
3. Check each result’s optional **Available** Condition, resolve admitted quantities and targets, then apply all resolved results in order. An unset Available field requires no Condition evaluation.

All selected results resolve before the first change. An unavailable set, failed Chance, or disabled result does not select a replacement or reroll. A 100% roll still needs enough room for placement.

## Fixed facts, ordered changes

| Stays fixed for this attempt | Reads the changes made so far |
| --- | --- |
| [Outcome](../glossary.md#outcome) [Conditions](../glossary.md#condition), [Order](../glossary.md#order) recipient requirements, chance decisions, quantities, and query-selected identities | Free cells, actual [Counter](../glossary.md#counter) balances, active work, and whether captured [Items](../glossary.md#item) still exist |
| Captured Condition origins and ordinary [Drop](../glossary.md#drop) anchors | [Move](../glossary.md#move)’s current [Self](../glossary.md#self) cell, [Board](../glossary.md#board) and route |

A positioned Drop uses its coordinates as the nearest-free placement anchor after ordinary destination initialization. It creates the complete quantity without invoking [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive).

For example, **Time → Midnight** does not make a later Night-gated Outcome become eligible in the same table. A later conditional [Interval](../glossary.md#interval) pulse can observe the resulting state.

Counter changes still accumulate in order and clip after each change. At Health **2**, with Minimum **0**, **Subtract 5 → Add 2** leaves **2**; **Add 2 → Subtract 5** leaves **0**.

Nested Apply / Receive rules keep the outer attempt’s query population and facts. Their exact Self and physical context follow the actual interaction participants; newly created Items do not join earlier query results.

## A skipped result is different from a block

| Situation | Result |
| --- | --- |
| [Chance](../glossary.md#roll-and-chance) misses, a result is disabled, or no set is eligible | Accepted with no result from that selection. |
| [Move](../glossary.md#move) has no legal step/contact, or [Self](../glossary.md#self) is held | Blocks the attempt. |
| Self was retired by an earlier [Remove](../glossary.md#remove) or [Replace](../glossary.md#replace) | Later Self results do nothing; they do not affect the replacement. |
| Previous [Space](../glossary.md#space) navigation has no history | Accepted without travel. |
| Transport to Previous Space has no history | Blocks the attempt. |
| Required placement cannot fit, selected [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) rejects, or nobody accepts an [Order](../glossary.md#order) | Blocks the attempt. |

> **[Production](../glossary.md#production) can pay for a valid no-op.** Its [Inputs](../glossary.md#input) were spent when work started. Use the recipe's **[Available](../glossary.md#available)** to prevent unwanted starts and **[Run while](../glossary.md#run-while)** to pause paid work until a requirement passes. An Outcome's own Available skips that result when false.

Missing authored references are configuration errors, not an invitation to try another random alternative.

## What happens after a block?

| Caller | What remains and what happens next |
| --- | --- |
| **Manual [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive)** | Undo the whole interaction. The player can retry. |
| **[Interval](../glossary.md#interval)** | Undo the attempt, consume this pulse, and try a new attempt at the next pulse. |
| **[Production](../glossary.md#production) completion** | Undo the output attempt, keep the ready [Job](../glossary.md#job), and retry its output later. |

Intervals and Apply / Receive have no [Inputs](../glossary.md#input); their [Outcomes](../glossary.md#outcome) roll back together. A consumed timer pulse and elapsed time remain spent.

Both Apply / Receive branches commit their direct Outcomes together. Their [Sequence](../glossary.md#direct-outcomes), roll and weighted-set forms exclude [Move](../glossary.md#move); a Move contact cannot start another Move. See [Movement](movement.md).

## Production already paid at start

A refused start retains no request and pays nothing; all attempted input changes are undone. Successful start permanently spends material ingredients, including their belongings and [Inventories](../glossary.md#inventory). Tools stay on the [Board](../glossary.md#board) and use ordinary live [Run while](../glossary.md#run-while) [Conditions](../glossary.md#condition); no identity is held for work. A blocked completion does **not** undo the start or charge again. It keeps the same ready [Job](../glossary.md#job), captured duration and earned work with no automatic output timeout.

This also applies to **zero-duration [Production](../glossary.md#production)**: it starts and pays, then waits as a ready Job at **0** for a later eligible [Tick](../glossary.md#tick). Run while must still pass at that step. A blocked output retains the Job for retry. Cancelling started work does not refund consumed materials.

## Repeated randomness and cycles

Unchanged [Production](../glossary.md#production) retries retain their random choices. Changing eligibility can change the next resolved attempt. [Interval](../glossary.md#interval)’s next pulse is a fresh attempt. Repeated blocked retries are not free rerolls.

A Production or Interval [Outcome](../glossary.md#outcome) table admits at most **128 living, unheld [Move](../glossary.md#move) evaluations** across its selected direct results and rolls. At that limit, further Moves are skipped; other results continue.

Conditional automation follows ordinary timer pulses. Chained [Item](../glossary.md#item) changes may take several pulses; the simulation does not keep observing until the world settles.

[Manual Apply / Receive rules](interactions.md) · [Movement](movement.md) · [Item lifecycle](item-lifecycle.md) · [Orders](orders.md)

# Replace, Stack, Restore, and Remove

**Choose whether to preserve this exact Item, suspend it, or destroy it.** These choices affect work, Counters, timers, and Inventory contents.

| Outcome | Identity and state | Useful for |
| --- | --- | --- |
| **Replace** | Keep the same identity and location; switch definition. Keep Inventory rooms and transfer matching Counter Names. Start the replacement’s fresh timers and Reaction state. | Foundation becomes House. |
| **Stack** | Put this exact form to sleep and create a fresh active form above it. | A temporary transformation that can return. |
| **Restore** | Retire the active form and wake its exact predecessor at the current location. Without a predecessor, remove it. | End that transformation. |
| **Remove** | Destroy the acting Item using normal cancellation and return rules. | Consume a key or extinguish a torch. |

## Replace needs a settled Item

Other queued or active work, buffered inputs, outbound deliveries, or a player-changed **Default selection** block Replace. That selection counts as stored state even when the player chose **None**; it does not mean work repeats automatically. A Production can replace itself on completion because its own finishing Job has already been detached; another queued request can still block that result.

Matching technical Counter **Names** retain their values and clip to the new bounds. New Names initialize normally; removed Names disappear. A full Initial value on the new definition does not repair an exhausted Counter.

Replace preserves the Item’s rooms and Merge history, but discards sleeping predecessors. It does not act like removing one Item and spawning another.

## Sleep and resume work

Stack preserves the old form’s accepted queue, selected materials, active Job, Counter values, timer phase, and rooms. That form’s own work and timers pause. The fresh active form starts with its own defaults and inherits none of that work.

Owned Inventories keep simulating independently, including rooms belonging to sleeping forms. Use **In stack** Conditions when their behavior should depend on the owner sleeping.

Restore wakes the saved form with its existing values and remaining work. It does not heal it, reset its timers, or fire an already-exhausted Lifetime again. The outgoing form’s own rooms are destroyed and its work is cancelled normally. Movement carries the sleeping chain, so restoration uses the current location.

At **64 forms including the active top**, another Stack blocks the whole attempt.

## Later Outcomes keep their original subject

**Stack → Move** does not move the new top. **Restore → Drop Self** does not transport the restored predecessor. Those results still address the outgoing original subject, which is no longer an eligible Board Item.

Counter results also retain their captured definition: replacing a target with a different definition earlier in the same attempt does not redirect a later Counter Add into that new definition. Use direct Counter Add for healing or repair.

Ordinary Item drops can still use the captured placement anchor. A configured Merge branch that loses its required participant instead rejects the entire interaction.

## Destruction and return capacity

Remove and Restore may need to return unused buffered inputs or reserved tools. If those returns cannot fit, the action blocks. Removal also destroys owned Inventories, nested contents, and attached sleeping forms; it does not finish their recipes or fire their expiry results.

Held ingredients keep their own Lifetime. Reaching zero alone does nothing, but an authored removal or transformation can invalidate the producer’s inputs and abort its work.

**Reset Space is deliberate destruction:** it discards that room’s contents and work without refunds or terminal outputs. If a Space-owned Line resets its own executing room, the old execution stops; its remaining Outcomes are skipped. Use the rebuilt layout or a new activation for follow-up behavior. An Item-owned reset retains the room address, so later ordinary drops can use the rebuilt Board.

Destroying an Inventory similarly stops results anchored there; later results do not recreate the destroyed room.

[Outcome failure and retries](outcome-flow.md) · [Inventories](inventories.md)

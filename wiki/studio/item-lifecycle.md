# Replace and Remove

**Replace creates a fresh Item. Remove leaves none.** Both retire the acting Item and clean up its work and possessions.

| Outcome | Result | Use it for |
| --- | --- | --- |
| **Replace** | Remove exact Board Self, then create the selected Item in its released cell. | Foundation becomes House; a torch becomes Ash. |
| **Remove** | Destroy exact Self using normal cancellation and material-return rules. | Consume a key or extinguish a torch. |

## A fresh copy in the same cell

In **Replace**, choose the new definition with **Item**. Even choosing the same definition creates a new copy:

- Counters start at their **Initial values**; timers and Reactions start fresh.
- Old Jobs and queued requests are cancelled. Player Default selections and interaction history do not transfer.
- Owned Inventories and their nested contents are destroyed.
- Replacing an Item held by the player ends that drag.

Replace can cancel busy work. It needs no extra cell for the replacement itself, but returned tools and unused ingredients still need space. The new Item occupies the old cell before those returns are placed; a failed return undoes the whole attempt.

> **Only changing the picture?** Use [conditional Materials](materials.md#change-appearance-with-a-condition). They preserve the Item, its Counters, work, and rooms.

## Later Outcomes keep their original subject

After **Replace** or **Remove**, later Self operations do nothing. **Replace → Move**, **Counter Outcome**, or **Order → Self** still address the retired original; they do not affect the fresh copy.

Ordinary Item creation can still use the captured placement anchor. A configured Apply / Receive branch that loses its required participant instead rejects the entire interaction, even when the replacement uses the same definition.

## Destruction and return capacity

Remove and Replace discard the owner’s work and recursively destroy its Inventories. No unused materials or tools are held for return. Already consumed materials and Counter payments are not refunded. Destruction does not finish recipes or fire expiry results.

Every surviving ingredient and tool keeps its own Board location and Intervals. Consumed ingredients are gone at successful start, so they cannot expire or invalidate a running Job later. A tool’s disappearance can make live Available fail and pause work; any matching replacement can resume it.

**Reset Space** discards that room’s contents and work without refunds. A Space-owned reset stops the old execution and skips its remaining Outcomes. An Item-owned reset keeps the room address, so later ordinary drops can use the rebuilt Board.

Destroying an Inventory stops results anchored there; later results do not recreate it.

[Outcome failure and retries](outcome-flow.md) · [Inventories](inventories.md)

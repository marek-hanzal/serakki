# Replace and Remove

**[Replace](../glossary.md#replace) creates a fresh [Item](../glossary.md#item). [Remove](../glossary.md#remove) leaves none.** Both retire the acting Item and clean up its work and possessions.

| [Outcome](../glossary.md#outcome) | Result | Use it for |
| --- | --- | --- |
| **Replace** | Remove exact [Board](../glossary.md#board) [Self](../glossary.md#self), then create the selected Item in its released cell. | Foundation becomes House; a torch becomes Ash. |
| **Remove** | Destroy exact Self, its work and its owned [Inventories](../glossary.md#inventory). | Consume a key or extinguish a torch. |

## A fresh copy in the same cell

In **[Replace](../glossary.md#replace)**, choose the new definition with **[Item](../glossary.md#item)**. Even choosing the same definition creates a new copy:

- [Counters](../glossary.md#counter) start from **Initial Counters**; timers start fresh. Add **Transfer Counter** after Replace for each prior Counter value and bounds that should continue.
- Old [Jobs](../glossary.md#job) are cancelled. Interaction history does not transfer.
- Owned [Inventories](../glossary.md#inventory) and their nested contents are destroyed.
- A [held Item](../glossary.md#held-item) cannot be replaced by another action while the player is dragging it. The player’s own drop can replace it through an interaction.

Replace can cancel busy work. Its new copy uses the released cell. A running Job's ingredients were already consumed when that Job started.

> **Only changing the picture?** Use [conditional Materials](materials.md#change-appearance-with-a-condition). They preserve the Item, its Counters, work, and rooms.

## Later Outcomes keep their original subject

After **[Replace](../glossary.md#replace)** or **[Remove](../glossary.md#remove)**, later ordinary [Self](../glossary.md#self) operations do nothing. **Transfer Counter** is an explicit exception with its own target: the exact successful Replace successor within that same plan. **Replace → [Move](../glossary.md#move)**, **[Counter](../glossary.md#counter) [Outcome](../glossary.md#outcome)**, or **[Order](../glossary.md#order) → Self** still address the retired original; they do not affect the fresh copy.

Ordinary [Item](../glossary.md#item) creation can still use the captured placement anchor. A configured [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) branch that loses its required participant instead rejects the entire interaction, even when the replacement uses the same definition.

## Destruction and paid work

[Remove](../glossary.md#remove) and [Replace](../glossary.md#replace) discard the owner’s work and recursively destroy its [Inventories](../glossary.md#inventory). No unused materials or tools are held for return. Already consumed materials are not refunded. Completion [Counter](../glossary.md#counter) changes do not occur when work is discarded. Destruction does not finish recipes or fire expiry results.

Every surviving ingredient and tool keeps its own [Board](../glossary.md#board) location and [Intervals](../glossary.md#interval). Consumed ingredients are gone at successful start, so they cannot expire or invalidate a running [Job](../glossary.md#job) later. A tool’s disappearance can make live [Run while](../glossary.md#run-while) fail and pause work; any matching replacement can resume it.

**Reset [Space](../glossary.md#space)** discards that room’s contents and work without refunds. An [Item](../glossary.md#item)-owned reset keeps the room address, so later ordinary drops can use the rebuilt Board.

Destroying an Inventory stops results anchored there; later results do not recreate it.

[Outcome failure and retries](outcome-flow.md) · [Inventories](inventories.md)

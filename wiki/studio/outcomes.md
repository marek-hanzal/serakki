# Outcomes

**An [Outcome](../glossary.md#outcome) is one change made by an action.** Open an action’s **Set up outcomes**, choose **[Direct outcomes](../glossary.md#direct-outcomes)**, then add the changes in order. In **Create outcome**, choose the operation directly. Its optional **[Available](../glossary.md#available)** field selects a [Condition](../glossary.md#condition) that must pass. Choose **[Rolls](../glossary.md#roll-and-chance)** for chance-based groups or **[Weighted sets](../glossary.md#weighted-sets)** for alternatives.

## Change Items

| [Outcome](../glossary.md#outcome) in Studio | What it does | Use it for |
| --- | --- | --- |
| **[Replace](../glossary.md#replace)** | [Remove](../glossary.md#remove) [Self](../glossary.md#self) and create the selected **[Item](../glossary.md#item)** in its cell. The new copy starts fresh; old work and owned [Inventories](../glossary.md#inventory) are cleaned up. | Foundation → House; Dry pipe → Wet pipe. |
| **Remove** | Remove the exact Item running this Outcome. | A consumed key or burned-out torch. |
| **[Drop - Local](../glossary.md#drop)** | Create selected Items near the placement anchor. | Fruit beside a tree. |
| **Drop - Random** | Create selected Items near random cells on this [Board](../glossary.md#board). | Scatter seeds. |
| **[Move](../glossary.md#move)** | Wander or approach a selected target by one neighboring step/contact. A blocked Move blocks the attempt. It preserves identity. | Wandering creatures. |

For Drop, **Place → Self** relocates the existing Item instead of creating copies. **Destination** can select a global [Space](../glossary.md#space), an Inventory, or the Previous Space. Transporting an Item does not move the player’s view.

> **Who is Self?** Usually the Item running the action. In an [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive)’s **Target Item** branch, it is the receiving Item—even when the interaction was defined on the dragged tool.

[Compare Replace and Remove](item-lifecycle.md) · [Movement and targeted drops](movement.md)

## Change values and the world

| [Outcome](../glossary.md#outcome) in Studio | What it does | Use it for |
| --- | --- | --- |
| **[Counter](../glossary.md#counter)** | Apply a signed **Change** to actual Self, clipping at its instance limits. A missing Counter is a no-op. | Deal damage or restore energy. |
| **Transfer Counter** | After Replace, copy one Counter value and its limits from retired Self to its exact successor in this plan. | Preserve Health through a transformation. |
| **[Order](../glossary.md#order)** | Immediately start one exact [Production](../glossary.md#production) on an idle Self or selected [Board](../glossary.md#board) [Item](../glossary.md#item) with all inputs ready. Success creates paid work; refusal retains no intent. | Dispatch tickets to a machine. |
| **Time** | Set the shared world clock. It does not finish work or advance timers. | A device that turns day into night. |
| **[Atmosphere](../glossary.md#atmosphere)** | Select this room's Atmosphere and [transition](../glossary.md#transition) duration; zero switches immediately. Other rooms keep their own setting. | A beacon brings a storm. |
| **[Playlist](../glossary.md#playlist)** | Select a named playlist with a crossfade; an empty playlist plays silence. | Change the mood on entering danger. |

Open the **Counter** field to choose an identity from **Counters**. The instance may receive it through transfer even when the Item does not declare it in Initial Counters. For Production, require the starting balance through **[Available](../glossary.md#available)** and apply the change in completion Outcomes. A Counter Outcome clips at the bounds; it does not reserve a balance or reject a partial decrease.

An Atmosphere change travels left to right over its **Transition duration** (00:00–24:00). Choosing the selected target again preserves its progress. A different target starts from the previous target, so interrupting a change can visibly jump. An Atmosphere selection survives leaving and saving; **Reset [Space](../glossary.md#space)** restores the starting setting. It changes the room where the action runs, even when you are viewing another room.

[Configure Orders and recipient selection.](orders.md)

## Travel and reset

| [Outcome](../glossary.md#outcome) in Studio | What it does | Use it for |
| --- | --- | --- |
| **[Space](../glossary.md#space)** | Enter a named global Space. | A portal to another [Board](../glossary.md#board). |
| **Previous Space** | Return to the last Space left; do nothing without history. | A return portal. |
| **[Inventory](../glossary.md#inventory)** | Open the acting [Item](../glossary.md#item)’s own room, using the chosen Space as its initial layout. | A chest or a portable home. |
| **Reset Space** | Replace the action’s Board, or the chosen Target Space, with a Space’s starting layout. | Restart a puzzle. |

## Give a place automatic behavior

Place a controller [Item](../glossary.md#item) in the [Space](../glossary.md#space) and add an [Interval](../glossary.md#interval) to that Item. Its [Outcomes](../glossary.md#outcome) can spawn wildlife, change the room's [Atmosphere](../glossary.md#atmosphere) or [Order](../glossary.md#order) a machine to work. [Build a rabbit burrow.](examples/living-space.md)

## Control the result

- Choose **[Direct outcomes](../glossary.md#direct-outcomes)** for ordinary results. Add the changes directly without creating a [Roll](../glossary.md#roll-and-chance).
- Add [Outcomes](../glossary.md#outcome) in the order they should run.
- Choose **Rolls** and set **Chance** for a group of results that should happen only sometimes.
- Choose **[Weighted sets](../glossary.md#weighted-sets)** when only one alternative should run; **Set weight** controls which set is chosen. Each set can contain Direct outcomes or Rolls.
- Production recipes, [Intervals](../glossary.md#interval), [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) participant branches, weighted sets and individual Outcomes each have an optional **[Available](../glossary.md#available)** [Condition](../glossary.md#condition). Rolls use **Chance** for their shared check. Leave Available unset for unrestricted availability, or assign a real requirement. A failed result Condition skips that result without rerolling.

> **Leave room for results.** Ordinary drops require capacity for their whole quantity. [Replace](../glossary.md#replace) uses [Self](../glossary.md#self)’s released cell, without returning stored ingredients or tools.

[Read how gates, ordered changes, rollback, and retries work.](outcome-flow.md)

## Simplify existing Items

Use **Optimize** above the [Items](../glossary.md#item) grid to simplify outcomes throughout this project’s Item catalogue, including Items hidden by search. It preserves gameplay and identities while removing unnecessary guaranteed [Rolls](../glossary.md#roll-and-chance) and selection wrappers. The result reports how many Items changed; repeating it leaves optimized Items alone.

[Build](../glossary.md#build) also applies these simplifications to its output, for eligible direct plans. Your authored project remains unchanged until you use Optimize.

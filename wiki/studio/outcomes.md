# Outcomes

**An Outcome is one change made by an action.** Add it inside a Line’s **Outcomes → outcome set → Guaranteed → +**.

## Change Items

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Replace** | Change Self into the Replacement Item in place, keeping its identity and Inventory. Fresh timers and Reaction state come from the replacement. | Foundation → House; Dry pipe → Wet pipe. |
| **Stack** | Keep the current Item asleep beneath a new active form. | A temporary transformation. |
| **Restore** | Remove the active form and restore its predecessor. Without one, remove the Item. | Return from that temporary form. |
| **Remove** | Remove the exact Item running this Outcome. | A consumed key or burned-out torch. |
| **Drop - Local** | Create selected Items near the placement anchor. | Fruit beside a tree. |
| **Drop - Random** | Create selected Items near random cells on this Board. | Scatter seeds. |
| **Move** | Move Self to a random eligible cell in Move range; a matching occupant can trigger a Merge. No destination means no-op; it never swaps. | Wandering creatures. |

For Drop, **Place → Self** relocates the existing Item instead of creating copies. **Destination** can select a global Space, an Inventory, or the Previous Space. Transporting an Item does not move the player’s view.

> **Who is Self?** Usually the Item running the Line. In a Merge’s **Target Item** branch, it is the receiving Item—even when the Line was defined on the dragged tool.

[Compare Replace, Stack, Restore, and Remove](item-lifecycle.md) · [Movement and positioned drops](movement.md)

## Change values and the world

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Counter** | Add or subtract Amount on Self or selected matching Items, clipping to the Counter’s limits. | Deal damage or restore energy. |
| **Order** | Queue one exact Production use on Self or one selected Board Item. Acceptance is a request, not completed work. | Dispatch tickets to a machine. |
| **Time** | Set the shared world clock. It does not finish work or advance timers. | A device that turns day into night. |
| **Atmosphere** | Blend this room into a selected Atmosphere over one game minute. Other rooms keep their own setting. | A beacon brings a storm. |
| **Playlist** | Select background music with a crossfade; Global playlist returns to the initial pool. | Change the mood on entering danger. |

Create the value in **Logic → Counters** first. **Counter Inputs** are for costs that must be affordable before the action starts. A Counter Outcome is a change, not a payment check.

An Atmosphere selection survives leaving and saving; **Reset Space** restores the starting setting. It changes the room where the action runs, even when you are viewing another room.

[Configure Orders and recipient selection.](orders.md)

## Travel and reset

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Space** | Enter a named global Space. | A portal to another Board. |
| **Previous Space** | Return to the last Space left; do nothing without history. | A return portal. |
| **Inventory** | Open the acting Item’s own room, using the chosen Space as its initial layout. | A chest or a portable home. |
| **Reset Space** | Replace the action’s Board, or the chosen Target Space, with a Space’s starting layout. | Restart a puzzle. |

## Outcomes on a Space

Space Lines can **drop new Items**, change **Counters on selected Items**, **Order selected Items**, set **Time, Atmosphere, or Playlist**, travel, and reset a Space. Self changes, Move, Drop Self, and Inventory destinations need an Item and are unavailable here.

## Control the result

- Start with **one outcome set** and **one Guaranteed roll**.
- Add Outcomes in the order they should run.
- Use **Chance** for a group of results that share one chance check.
- Add several sets with **Set weight** when only one alternative should be chosen.
- Each set and result can have its own **Enable / Disable** Conditions; Disable wins.

> **Leave room for results.** Ordinary drops require capacity for their whole quantity. Replace also rejects other live work, buffers, deliveries, or a player-changed Default selection, including None; its own completing Job is already detached.

[Read how gates, ordered changes, rollback, and retries work.](outcome-flow.md)

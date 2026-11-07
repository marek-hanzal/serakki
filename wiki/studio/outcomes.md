# Outcomes

**An Outcome is one change made by an action.** Choose **Direct outcomes** inside a Line’s **Outcomes**, then add the changes in order. In **Create outcome**, choose the operation directly. Its optional **Available** field selects a Condition that must pass. Choose **Rolls** for chance-based groups or **Weighted sets** for alternatives.

## Change Items

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Replace** | Remove Self and create the selected **Item** in its cell. The new copy starts fresh; old work and owned Inventories are cleaned up. | Foundation → House; Dry pipe → Wet pipe. |
| **Remove** | Remove the exact Item running this Outcome. | A consumed key or burned-out torch. |
| **Drop - Local** | Create selected Items near the placement anchor. | Fruit beside a tree. |
| **Drop - Random** | Create selected Items near random cells on this Board. | Scatter seeds. |
| **Move** | Wander or approach a selected target by one neighboring step/contact. A blocked Move blocks the attempt. It preserves identity. | Wandering creatures. |

For Drop, **Place → Self** relocates the existing Item instead of creating copies. **Destination** can select a global Space, an Inventory, or the Previous Space. Transporting an Item does not move the player’s view.

> **Who is Self?** Usually the Item running the Line. In an Apply / Receive’s **Target Item** branch, it is the receiving Item—even when the Line was defined on the dragged tool.

[Compare Replace and Remove](item-lifecycle.md) · [Movement and targeted drops](movement.md)

## Change values and the world

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Counter** | Apply a signed **Change** to Self or selected matching Items, clipping to the Counter’s limits. | Deal damage or restore energy. |
| **Order** | Queue one exact Production use on Self or one selected Board Item. Acceptance is a request, not completed work. | Dispatch tickets to a machine. |
| **Time** | Set the shared world clock. It does not finish work or advance timers. | A device that turns day into night. |
| **Atmosphere** | Blend this room into a selected Atmosphere over one game minute. Other rooms keep their own setting. | A beacon brings a storm. |
| **Playlist** | Select background music with a crossfade; Global playlist returns to the initial pool. | Change the mood on entering danger. |

Open the **Counter** field to choose or create a Counter on this Item. **Counter Inputs** are for costs that must be affordable before the action starts. A Counter Outcome is a change, not a payment check.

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

## Keep a Line selected

**Lock** keeps the current weighted pool’s chosen Line until **Unlock when** passes. Use it for a creature that keeps hunting instead of switching between hunting and wandering on every Interval pulse. Leave **Unlock when** unset for a permanent Lock. The selected reference’s Available Condition and the Line’s Inputs still apply: if it cannot run, the pool waits rather than selecting another Line.

Interval, Lifetime, each Reaction and each Apply / Receive participant pool keep separate choices, even when they share a Line. **Production cannot use Lock** because it already runs a fixed Line. Space timers and Reactions can use it.

Unlock is checked before the next ordinary Line choice. When it passes, the pool makes one normal selection; it may choose the same Line. The release commits with an accepted activity, including a no-op. If no Line is ready or the activity fails, the original Lock is restored. The next ordinary opportunity checks Unlock again before Line readiness. Unlock does not restart a completed Lifetime or Reaction. If the Condition already passes when Lock runs, no lock is stored. Repeating the same Lock makes no additional change; conflicting active Locks block the complete attempt.

Lock keeps the **Line**, not its Outcome set, chance result, Move target Item or route. Those resolve normally on every attempt. Apply / Receive stores the choice on its author, while unlock uses the current participant and origin. Saving preserves the choice; Remove, Replace and Space reset discard that owner’s choices. A blocked attempt undoes both releases and new Locks together with its other Outcomes, including when a later participant or enclosing interaction fails.

For example, a tree keeps Line A until a dwarf appears. At the next choice the dwarf is present, so the pool selects again. Line B is selected but its output does not fit: the failed activity restores A's Lock. If the dwarf leaves before the next choice, the tree keeps A. If the dwarf stays, Unlock passes again and the pool may choose B; a successful attempt commits the release and any new Lock.

## Control the result

- Choose **Direct outcomes** for ordinary results. Add the changes directly without creating a Roll.
- Add Outcomes in the order they should run.
- Choose **Rolls** and set **Chance** for a group of results that should happen only sometimes.
- Choose **Weighted sets** when only one alternative should run; **Set weight** controls which set is chosen. Each set can contain Direct outcomes or Rolls.
- Productions, weighted Line candidates, Apply / Receive interactions, Rolls, weighted sets and individual Outcomes each have an optional **Available** Condition. Leave it unset for unrestricted availability, or assign a real requirement. A failed result Condition skips that result without rerolling.

> **Leave room for results.** Ordinary drops require capacity for their whole quantity. Replace uses Self’s released cell, but returning unused ingredients and reserved tools still needs space.

[Read how gates, ordered changes, rollback, and retries work.](outcome-flow.md)

## Simplify existing Items

Use **Optimize** above the Items grid to simplify outcomes throughout this project’s Item catalogue, including Items hidden by search. It preserves gameplay and identities while removing unnecessary guaranteed Rolls and selection wrappers. The result reports how many Items changed; repeating it leaves optimized Items alone.

Build also applies these simplifications to its output, including Space Lines. Your authored project remains unchanged until you use Optimize.

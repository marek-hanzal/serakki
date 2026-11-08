# Outcomes

**An Outcome is one change made by an action.** Open an action’s **Set up outcomes**, choose **Direct outcomes**, then add the changes in order. In **Create outcome**, choose the operation directly. Its optional **Available** field selects a Condition that must pass. Choose **Rolls** for chance-based groups or **Weighted sets** for alternatives.

## Change Items

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Replace** | Remove Self and create the selected **Item** in its cell. The new copy starts fresh; old work and owned Inventories are cleaned up. | Foundation → House; Dry pipe → Wet pipe. |
| **Remove** | Remove the exact Item running this Outcome. | A consumed key or burned-out torch. |
| **Drop - Local** | Create selected Items near the placement anchor. | Fruit beside a tree. |
| **Drop - Random** | Create selected Items near random cells on this Board. | Scatter seeds. |
| **Move** | Wander or approach a selected target by one neighboring step/contact. A blocked Move blocks the attempt. It preserves identity. | Wandering creatures. |

For Drop, **Place → Self** relocates the existing Item instead of creating copies. **Destination** can select a global Space, an Inventory, or the Previous Space. Transporting an Item does not move the player’s view.

> **Who is Self?** Usually the Item running the action. In an Apply / Receive’s **Target Item** branch, it is the receiving Item—even when the interaction was defined on the dragged tool.

[Compare Replace and Remove](item-lifecycle.md) · [Movement and targeted drops](movement.md)

## Change values and the world

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Counter** | Apply a signed **Change** to the actual Self participant, clipping to its Counter’s limits. | Deal damage or restore energy. |
| **Order** | Immediately start one exact Production on an idle Self or selected Board Item with all inputs ready. Success creates paid work; refusal retains no intent. | Dispatch tickets to a machine. |
| **Time** | Set the shared world clock. It does not finish work or advance timers. | A device that turns day into night. |
| **Atmosphere** | Select this room's Atmosphere and transition duration; zero switches immediately. Other rooms keep their own setting. | A beacon brings a storm. |
| **Playlist** | Select background music with a crossfade; Global playlist returns to the initial pool. | Change the mood on entering danger. |

Open the **Counter** field to choose or create a Counter on this Item. For Production, require the starting balance through **Available** and apply the change in completion Outcomes. A Counter Outcome clips at the bounds; it does not reserve a balance or reject a partial decrease.

An Atmosphere change travels left to right over its **Transition duration** (00:00–24:00). Choosing the selected target again preserves its progress. A different target starts from the previous target, so interrupting a change can visibly jump. An Atmosphere selection survives leaving and saving; **Reset Space** restores the starting setting. It changes the room where the action runs, even when you are viewing another room.

[Configure Orders and recipient selection.](orders.md)

## Travel and reset

| Outcome in Studio | What it does | Use it for |
| --- | --- | --- |
| **Space** | Enter a named global Space. | A portal to another Board. |
| **Previous Space** | Return to the last Space left; do nothing without history. | A return portal. |
| **Inventory** | Open the acting Item’s own room, using the chosen Space as its initial layout. | A chest or a portable home. |
| **Reset Space** | Replace the action’s Board, or the chosen Target Space, with a Space’s starting layout. | Restart a puzzle. |

## Give a place automatic behavior

Place a controller Item in the Space and add an Interval to that Item. Its Outcomes can spawn wildlife, change the room's Atmosphere or Order a machine to work. [Build a rabbit burrow.](examples/living-space.md)

## Control the result

- Choose **Direct outcomes** for ordinary results. Add the changes directly without creating a Roll.
- Add Outcomes in the order they should run.
- Choose **Rolls** and set **Chance** for a group of results that should happen only sometimes.
- Choose **Weighted sets** when only one alternative should run; **Set weight** controls which set is chosen. Each set can contain Direct outcomes or Rolls.
- Productions, Intervals, Apply / Receive interactions, Rolls, weighted sets and individual Outcomes each have an optional **Available** Condition. Leave it unset for unrestricted availability, or assign a real requirement. A failed result Condition skips that result without rerolling.

> **Leave room for results.** Ordinary drops require capacity for their whole quantity. Replace uses Self’s released cell, without returning stored ingredients or tools.

[Read how gates, ordered changes, rollback, and retries work.](outcome-flow.md)

## Simplify existing Items

Use **Optimize** above the Items grid to simplify outcomes throughout this project’s Item catalogue, including Items hidden by search. It preserves gameplay and identities while removing unnecessary guaranteed Rolls and selection wrappers. The result reports how many Items changed; repeating it leaves optimized Items alone.

Build also applies these simplifications to its output, for eligible direct plans. Your authored project remains unchanged until you use Optimize.

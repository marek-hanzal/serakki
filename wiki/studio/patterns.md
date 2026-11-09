# Build a mechanic

Choose a result you want, then follow its short setup.

| Make this happen | What you will use |
| --- | --- |
| [A lever opens a door](examples/lever-door.md) | [Production](../glossary.md#production), a [Condition](../glossary.md#condition), an [Interval](../glossary.md#interval), and [Replace](../glossary.md#replace). |
| [Water fills a pipe](examples/water-pipe.md) | [Groups](../glossary.md#group), directional [Patterns](../glossary.md#pattern), Intervals, and Replace. |
| [A wolf chooses its prey](examples/hunting-wolf.md) | Weighted [Outcomes](../glossary.md#outcome) choose a visible hunting form; [Move](../glossary.md#move) and [Apply](../glossary.md#apply) catch prey; a conditional Interval returns the wolf. |
| [Manual work becomes automated production](examples/production-orders.md) | Start one job, issue a batch ticket, then let a factory dispatch its own work. |
| [A hammer builds a house](examples/hammer-house.md) | A directional Apply / [Receive](../glossary.md#receive) sends an [Order](../glossary.md#order) to Foundation's Production. |
| [A Space comes alive](examples/living-space.md) | An [Item](../glossary.md#item) Interval spawns wildlife. |
| [A workbench needs a workshop](examples/workshop-only.md) | In [Space](../glossary.md#space) controls where a crafting Production is available. |

## From Serakki Mini

Try these in a fresh Studio project. The mine examples adapt ideas from Mini so you can build them without reconstructing its whole world.

| Make this happen | What you will use |
| --- | --- |
| [Mine a finite deposit](examples/finite-deposit.md) | Track the remaining ore on each rock and replace it when empty. |
| [Equip a dwarf and keep its health](examples/dwarf-pickaxe.md) | Transfer chosen Counters between forms. |
| [Pause a workbench when its saw leaves](examples/workbench-saw.md) | Pay for ingredients once and keep a reusable tool in reach. |
| [Light the way to a mine cart](examples/mine-lantern.md) | Make a lamp emit light and require its position with Pattern. |
| [Plant seeds and grow a pumpkin field](examples/pumpkin-field.md) | Give each crop its own growth timer. |
| [Water a hedge with a reusable pitcher](examples/pitcher-and-hedge.md) | Exchange pitcher forms and change the target in one interaction. |

## More ideas from the same pieces

- **A seed grows during daylight:** an [Atmosphere phase](rules.md#time) or world-time Rule gates an [Interval](../glossary.md#interval).
- **A lock opens near a lantern:** an [Item exists](rules.md#choose-the-fact) [Condition](../glossary.md#condition) selects the lantern [Item](../glossary.md#item) and triggers [Replace](../glossary.md#replace).
- **A gate opens at night:** a [Time of day range](rules.md#time) of **22:00–06:00** supplies a one-second Interval’s [Available](../glossary.md#available) Condition.
- **A torch burns out:** [Interval](gameplay.md#choose-a-trigger) runs [Remove](../glossary.md#remove) and [Drop - Local](../glossary.md#drop) → Ash.
- **A creature changes appearance at night:** [conditional Materials](materials.md#change-appearance-with-a-condition) switch its picture without losing health or work.
- **A tool wears out:** require Durability ≥ 1 in Available and add a [Counter change](counters.md#change-a-value) of −1 to its completion [Outcomes](../glossary.md#outcome).
- **A chest stores real Items:** [Inventory transport](inventories.md#put-a-fruit-into-it) moves the dragged Item into the receiver’s room.
- **A crystal glows in the dark:** [Emissive](materials.md#make-eyes-glow) keeps its surface visible; Item Lighting illuminates its surroundings.
- **A floating island has a changing sky:** the [Atmosphere Background](backgrounds.md) blends cloud and star [Materials](../glossary.md#material) with parallax.
- **Tickets assign work automatically:** an [Item Interval and Order](orders.md#dispatch-tickets-to-a-machine) spend a ticket when a ready machine starts work.
- **A creature wanders and interacts:** [Move](movement.md#make-a-creature-wander) enters empty cells or matching [Apply](../glossary.md#apply) / [Receive](../glossary.md#receive) rules, with no Swap.
- **An exhausted device resets completely:** [Replace](item-lifecycle.md) creates a fresh copy with its initial [Counters](../glossary.md#counter) and timers.

## Before combining mechanics

Read [Outcome ordering and retries](outcome-flow.md). Earlier results do not change later [Condition](../glossary.md#condition) answers, and a blocking result can undo previous results. A zero-duration job can still wait for output space.

> **Build the smallest version first.** One switch, one door, one test. Add sound, animation, alternate routes, and failure cases after the behavior is clear.

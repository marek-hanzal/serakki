# Build a mechanic

Choose a result you want, then follow its short setup.

| Make this happen | What you will use |
| --- | --- |
| [A lever opens a door](examples/lever-door.md) | Production, a Condition, an Interval, and Replace. |
| [Water fills a pipe](examples/water-pipe.md) | Groups, directional Patterns, Intervals, and Replace. |
| [A wolf chooses its prey](examples/hunting-wolf.md) | Weighted Outcomes choose a visible hunting form; Move and Apply catch prey; a conditional Interval returns the wolf. |
| [Manual work becomes automated production](examples/production-orders.md) | Start one job, issue a batch ticket, then let a factory dispatch its own work. |
| [A hammer builds a house](examples/hammer-house.md) | A directional Apply / Receive sends an Order to Foundation's Production. |
| [A Space comes alive](examples/living-space.md) | An Item Interval spawns wildlife. |
| [A workbench needs a workshop](examples/workshop-only.md) | In Space controls where a crafting Production is available. |

## More ideas from the same pieces

- **A seed grows only in sunlight:** [Illumination](rules.md#illumination) gates a Line in an Interval.
- **A lock opens near a lantern:** an [Item exists](rules.md#choose-the-fact) Condition selects the lantern Item and triggers Replace.
- **A gate opens at night:** a [Time of day range](rules.md#time) of **22:00–06:00** supplies a one-second Interval’s Available Condition.
- **A torch burns out:** [Interval](gameplay.md#choose-a-trigger) runs a Line with Remove and Drop - Local → Ash.
- **A creature changes appearance at night:** [conditional Materials](materials.md#change-appearance-with-a-condition) switch its picture without losing health or work.
- **A tool wears out:** require Durability ≥ 1 in Available and add a [Counter change](counters.md#change-a-value) of −1 to its completion Outcomes.
- **A chest stores real Items:** [Inventory transport](inventories.md#put-a-fruit-into-it) moves the dragged Item into the receiver’s room.
- **A crystal glows in the dark:** [Emissive](materials.md#make-eyes-glow) keeps its surface visible; Item Lighting illuminates its surroundings.
- **A floating island has a changing sky:** the [Atmosphere Background](backgrounds.md) blends cloud and star Materials with parallax.
- **Tickets assign work automatically:** an [Item Interval and Order](orders.md#dispatch-tickets-to-a-machine) spend a ticket when a ready machine starts work.
- **A creature wanders and interacts:** [Move](movement.md#make-a-creature-wander) enters empty cells or matching Apply / Receive rules, with no Swap.
- **An exhausted device resets completely:** [Replace](item-lifecycle.md) creates a fresh copy with its initial Counters and timers.

## Before combining mechanics

Read [Outcome ordering and retries](outcome-flow.md). Earlier results do not change later Condition answers, and a blocking result can undo previous results. A zero-duration job can still wait for output space.

> **Build the smallest version first.** One switch, one door, one test. Add sound, animation, alternate routes, and failure cases after the behavior is clear.

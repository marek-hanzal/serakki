# Make a Space come alive

Use a Rabbit burrow [Item](../../glossary.md#item) to grow a meadow’s rabbit population.

Create **Rabbit** and **Rabbit burrow** Items and a roomy **Meadow** [Space](../../glossary.md#space). Place the burrow in Meadow.

## Spawn up to three rabbits

1. Edit **Rabbit burrow → Behavior → [Interval](../../glossary.md#interval)**, choose **Create interval** and set **Period (mm:ss) → 5**.
2. On that Interval, choose **[Available](../../glossary.md#available) → Set up rules → [Item](../../glossary.md#item) count range**. Select **Rabbit**, **[Search area](../../glossary.md#search-area) → Any**, and **Maximum count → 2**.
3. Open **View outcomes → Create outcome → [Drop - Random](../../glossary.md#drop)**. Set **Place → Item**, choose **Rabbit**, set **Minimum / Maximum → 1**, and keep **Destination → Placement anchor**. Save.

**Try it:** open Studio’s [Board](../../glossary.md#board) on Meadow with **Default** timing. One rabbit appears every five seconds until there are three. If the population drops below three, later pulses replenish it.

> **Avoid an endless flood.** The count [Condition](../../glossary.md#condition) caps this spawner. Drops still need free cells; blocked pulses are skipped.

## Let a beacon bring a storm

Create a **Beacon** [Item](../../glossary.md#item) and a visibly different **Storm** [Atmosphere](../../glossary.md#atmosphere).

1. On Beacon, open **Behavior → [Interval](../../glossary.md#interval) → Create interval** and set **Period (mm:ss) → 1**.
2. Open **View outcomes → Create outcome → Atmosphere**, select **Storm**, and set **[Transition duration](../../glossary.md#transition)** to **00:01**.
3. Add **[Remove](../../glossary.md#remove)** after the Atmosphere [Outcome](../../glossary.md#outcome) and save. The beacon is spent when its pulse succeeds.

Paint a Beacon into Meadow's starting [Board](../../glossary.md#board) and save. After one second of local simulation, it selects Storm and disappears in the same atomic attempt. The front crosses that room from left to right over one game minute and continues after the beacon is gone.

## A timed event instead

For a visitor arriving after 30 seconds, give a waiting [Item](../../glossary.md#item) an [Interval](../../glossary.md#interval) whose action replaces it with the visitor. The waiting phase ends on success; a blocked arrival tries again 30 seconds later.

**Origin matters:** the burrow’s checks and local drops use that Item’s actual cell in its current [Space](../../glossary.md#space).

[Actions and timing](../gameplay.md) · [Outcomes](../outcomes.md)

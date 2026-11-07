# Make a Space come alive

Use a Rabbit burrow Item to grow a meadow’s rabbit population.

Create **Rabbit** and **Rabbit burrow** Items and a roomy **Meadow** Space. Place the burrow in Meadow.

## Spawn up to three rabbits

1. Edit **Rabbit burrow → Behavior → Interval**, choose **Create interval** and set **Period (mm:ss) → 5**.
2. On that Interval, choose **Available → Set up rules → Item count range**. Select **Rabbit**, **Search area → Any**, and **Maximum count → 2**.
3. Open **View outcomes → Create outcome → Drop - Random**. Set **Place → Item**, choose **Rabbit**, set **Minimum / Maximum → 1**, and keep **Destination → Placement anchor**. Save.

**Try it:** open Studio’s Board on Meadow with **Default** timing. One rabbit appears every five seconds until there are three. If the population drops below three, later pulses replenish it.

> **Avoid an endless flood.** The count Condition caps this spawner. Drops still need free cells; blocked pulses are skipped.

## Let a beacon bring a storm

Create a **Beacon** Item and a visibly different **Storm** Atmosphere.

1. On Beacon, open **Behavior → Reactions → Create reaction** and name it **Bring storm**.
2. Open **Condition → Set up rules → Item exists**. Select **Beacon** and **Search area → Self**. The placed Beacon satisfies its own trigger.
3. Choose **Set up outcomes → Direct outcomes → Create outcome → Atmosphere**, select **Storm**, set **Transition duration** to **00:01**, and save.

Paint a Beacon into Meadow's starting Board and save. On the live Board, its Reaction sends the Storm front across that room from left to right over one game minute. Removing the Beacon afterward leaves the selected Atmosphere active.

## A timed event instead

For a visitor arriving after 30 seconds, give a waiting Item an Interval whose action replaces it with the visitor. The waiting phase ends on success; a blocked arrival tries again 30 seconds later.

**Origin matters:** the burrow’s checks and local drops use that Item’s actual cell in its current Space.

[Actions and timing](../gameplay.md) · [Outcomes](../outcomes.md)

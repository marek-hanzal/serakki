# Make a Space come alive

Let a meadow grow its own rabbit population and react when a beacon appears. **The Space runs the behavior**; no helper Item is needed.

Create **Rabbit** and **Beacon** Items, a roomy **Meadow** Space, and a visibly different **Storm** Atmosphere. These steps edit **Meadow**.

## Spawn up to three rabbits

1. Open **Interval**, click **Enable**, and set **Duration (mm:ss) → 5**. Choose **View lines → Create Line** and name it **Spawn rabbit**.
2. On that Line, choose **Available → Set up rules → Item count range**. Select **Rabbit**, **Search area → Any**, and **Maximum count → 2**.
3. Add **Outcomes → Direct outcomes → Drop - Random**. Set **Place → Item**, choose **Rabbit**, set **Minimum / Maximum → 1**, and keep **Destination → Placement anchor**. Save.

**Try it:** open Studio’s Board on Meadow with **Default** timing. One rabbit appears every five seconds until there are three. If the population drops below three, later pulses replenish it.

> **Avoid an endless flood.** The count Condition caps this spawner. Drops still need free cells; blocked pulses are skipped.

## Let a beacon bring a storm

1. In Meadow’s **Reactions**, choose **Create reaction** and name it **Beacon brings storm**. Open **Condition → Set up rules → Item exists**, then select **Beacon** and **Search area → Any**.
2. Choose **View lines → Create Line**, name it **Bring storm**, and add **Direct outcomes → Atmosphere**. Select **Storm** and save.
3. In the Space’s **Board** editor, paint a Beacon and Save. Open the live Board: Meadow blends into Storm over one game minute.

Removing the Beacon does not undo the change. To restore the original atmosphere, add an opposite Condition using **Must not be met** and a second Reaction selecting that Atmosphere.

## A timed event instead

Use **Lifetime** for one attempt after a delay: for example, spawn a visitor after 30 seconds. Zero does not remove the Space, and a blocked attempt is spent. Use Interval when it should retry on later pulses.

**Origin matters:** nearby checks and local drops use **General → Execution origin**, normally the geometric center. Choose **Exact cell** if that center is disabled. The reference itself occupies no cell.

[Actions and timing](../gameplay.md) · [Outcomes](../outcomes.md)

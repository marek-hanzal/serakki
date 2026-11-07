# Make a Space come alive

Use a Rabbit burrow Item to grow a meadow’s rabbit population, and let the Space react when a beacon appears.

Create **Rabbit**, **Rabbit burrow** and **Beacon** Items, a roomy **Meadow** Space, and a visibly different **Storm** Atmosphere. Place the burrow in Meadow.

## Spawn up to three rabbits

1. Edit **Rabbit burrow → Behavior → Interval**, click **Enable**, select the Interval and set **Period (mm:ss) → 5**. Choose **On pulse → Lines → Create Line** and name it **Spawn rabbit**.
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

For a visitor arriving after 30 seconds, give a waiting Item an Interval whose action replaces it with the visitor. The waiting phase ends on success; a blocked arrival tries again 30 seconds later.

**Origin matters:** nearby checks and local drops use **General → Execution origin**, normally the geometric center. Choose **Exact cell** if that center is disabled. The reference itself occupies no cell.

[Actions and timing](../gameplay.md) · [Outcomes](../outcomes.md)

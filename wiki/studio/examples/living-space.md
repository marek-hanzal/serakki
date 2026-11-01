# Make a Space come alive

Let a meadow grow its own rabbit population and react when a beacon appears. **The Space runs the behavior**; no helper Item is needed.

Create **Rabbit** and **Beacon** Items, a roomy **Meadow** Space, and a visibly different **Storm** Atmosphere. These steps edit **Meadow**.

## Spawn up to three rabbits

1. Open **RuleSets**. Add **Room for rabbits** with **Item count range**: **Item → Rabbit**, **Search area → Any**, **Minimum count → 0**, **Maximum count → 2**.
2. In **Conditions**, add **Room for rabbits** and select that RuleSet under **Rule groups**.
3. In **Lines**, add **Spawn rabbit**. Set **Enable → Room for rabbits**, **Disable → Never**, and leave Inputs empty.
4. Add **Outcomes → outcome set → Guaranteed → Drop - Random**. Set **Place → Item**, choose **Rabbit**, set **Minimum / Maximum → 1**, and keep **Destination → Placement anchor**.
5. Open **Interval**, click **Enable**, set **Duration (seconds) → 5**, and add Line **Spawn rabbit**, Weight **1**. Save.

**Try it:** open Studio’s Board on Meadow with **Default** timing. One rabbit appears every five seconds until there are three. If the population drops below three, later pulses replenish it.

> **Avoid an endless flood.** The count Condition caps this spawner. Drops still need free cells; blocked pulses are skipped.

## Let a beacon bring a storm

1. In Meadow’s **RuleSets**, add **Beacon present**: **Item exists → Beacon**, **Search area → Any**. Create a matching **Condition** using that RuleSet.
2. In **Lines**, add **Bring storm**, leaving Inputs empty and the default Always / Never gates. Add a Guaranteed **Atmosphere** Outcome and select **Storm**.
3. In **Reactions**, add **Beacon brings storm**, select Condition **Beacon present**, and add Line **Bring storm**, Weight **1**. Save.
4. In the Space’s **Board** editor, paint a Beacon and Save. Open the live Board: Meadow blends into Storm over one game minute.

Removing the Beacon does not undo the change. To restore the original atmosphere, add an opposite Condition using **Must not be met** and a second Reaction selecting that Atmosphere.

## A timed event instead

Use **Lifetime** for one attempt after a delay: for example, spawn a visitor after 30 seconds. Zero does not remove the Space, and a blocked attempt is spent. Use Interval when it should retry on later pulses.

**Origin matters:** nearby checks and local drops use **General → Execution origin**, normally the geometric center. Choose **Exact cell** if that center is disabled. The reference itself occupies no cell.

[Actions and timing](../gameplay.md) · [Outcomes](../outcomes.md)

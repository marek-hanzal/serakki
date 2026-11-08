# Try your world

**Test one change at a time.** A working interaction is easier to extend than a Board full of unfinished systems.

## A useful test loop

1. **Save** the Item, Space, Material, or Atmosphere you changed.
2. Edit the test Space’s **Board** using **Paint Item** and **Item brush**, then **Save**.
3. Open Studio’s **Board**, select that Space, and choose **Default** timing.
4. Perform the player action: click, choose Production, or drag onto a target.
5. Check the result. Then remove one requirement and try again.

Saved behavior changes reset the live test simulation. Keep a simple starting layout you can repeat.

**Default** timing proves ordinary pacing. **Speed up** accelerates the simulation; **Manual** pauses automatic updates so you can advance with **Tick**. The Board clock can test a time or phase without changing the Project’s Initial time. **Reset** returns the test to its saved starting layout and initial clock.

Use **Preview language** to inspect translated content. It changes this Board preview, not the game’s authored English text.

## If nothing happens

| Check | Look for |
| --- | --- |
| Where is the recipe? | Open the Production, timer or Apply / Receive rule that should run it. |
| Are requirements met? | Available is unset or its Condition passes. Read any blocking hint. |
| Are materials in reach? | **Close** includes the eight neighboring cells. **Any** searches this Space. |
| Is there room? | Item drops need free cells. |
| Has the Interval reached its next pulse? | Its period must pass in the owner’s local simulation scope. |
| Did an Interval pulse pass? | A blocked action waits for the next period. Use Remove or Replace to end its phase. |
| Did a Counter reach its limit? | Check its value, costs and fixed limits on the Item definition. Zero has no implicit consequence. |

Use the Item’s **Explore → Diagnostics** for additional authoring checks.

> **Try both directions.** Hammer onto Foundation and Foundation onto Hammer are different interactions.

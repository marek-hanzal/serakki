# Build a house with a hammer

Drag a hammer onto a foundation: nearby materials become a house.

Create **Hammer**, **Foundation**, **House**, **Wood**, and **Stone** using [Studio setup](../overview.md).

## Set it up

1. Edit **Hammer → Logic → Lines**. Add **Build house**.
2. Under **Inputs**, add two **Materials — Consume** entries:

   | Required item | Minimum | Maximum | Search area |
   | --- | --- | --- | --- |
   | Wood | 2 | 2 | Close |
   | Stone | 1 | 1 | Close |

3. Under **Outcomes**, add one set, a **Guaranteed** roll, then **Replace**. Choose **Item → House**.
4. Open **Behavior → Apply**, click **+**, and use these settings:

   | Field | Choose |
   | --- | --- |
   | Apply to | Item → Foundation |
   | Run first | Target Item |
   | Lines | Target Item |

5. Use **+** to add Line **Build house**, Weight **1**. Leave **Dragged Item** unconfigured. Save.

**Self now means the Foundation:** its cell is the material search origin, and a fresh House replaces it there. Hammer stays put. No Production binding is needed.

## Try it

Place a Foundation, two Wood, and one Stone. Keep the materials in the Foundation's surrounding cells; **Close includes diagonals**. Drag Hammer onto Foundation.

The three materials disappear, the House appears, and the Hammer survives. Try with one Wood missing: nothing is spent. Add it and drag again.

> **Pitfall:** Direction matters: drag Hammer onto Foundation. If you configured an empty Dragged Item pool, remove its configuration with the trash beside the **Lines** participant selector; an empty configured pool blocks the interaction.

Next: [Outcomes](../outcomes.md) · [Lines and actions](../gameplay.md)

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

3. Under **Outcomes**, add one set, a **Guaranteed** roll, then **Replace**. Choose **House** as **Replacement Item**.
4. Open **Behavior → Merges**, click **Enable**, and use these settings:

   | Field | Choose |
   | --- | --- |
   | Interaction owner | When dragged |
   | Merge with | Item → Foundation |
   | Run first | Target Item |
   | Branch | Target Item |

5. Click **Configure branch**. Add Line **Build house**, Weight **1**. Leave the **Dragged Item** branch unconfigured. Save.

**Self now means the Foundation:** its cell is the material search origin, and it becomes the House. Hammer stays put. No Production binding is needed.

## Try it

Place a Foundation, two Wood, and one Stone. Keep the materials in the Foundation's surrounding cells; **Close includes diagonals**. Drag Hammer onto Foundation.

The three materials disappear, the House appears, and the Hammer survives. Try with one Wood missing: nothing is spent. Add it and drag again.

> **Pitfall:** Direction matters: drag Hammer onto Foundation. If you configured an empty Dragged Item branch, use **Clear branch**; an empty configured branch blocks the Merge.

Next: [Outcomes](../outcomes.md) · [Lines and actions](../gameplay.md)

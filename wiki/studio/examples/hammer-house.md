# Build a house with a hammer

Drag a hammer onto a foundation: nearby materials become a house.

Create **Hammer**, **Foundation**, **House**, **Wood**, and **Stone** using [Studio setup](../overview.md).

## Set it up

1. Edit **Hammer → Behavior → Apply**, choose **Create Apply rule**, and set **Apply to → Item → Foundation**.
2. Open **View target lines → Create Line**. Name it **Build house** and leave Weight at **1**.
3. Open **View inputs → Create input** and add two **Materials — Consume** entries.

   | Required item | Quantity | Search area |
   | --- | --- | --- |
   | Wood | 2 | Close |
   | Stone | 1 | Close |

4. Under **Outcomes**, choose **Set up outcomes → Direct outcomes → Create outcome → Replace** and select **House**. Leave **Dragged Item** unconfigured and save.

**Self now means the Foundation:** its cell is the material search origin, and a fresh House replaces it there. Hammer stays put. No Production is needed.

## Try it

Place a Foundation, two Wood, and one Stone. Keep the materials in the Foundation's surrounding cells; **Close includes diagonals**. Drag Hammer onto Foundation.

The three materials disappear, the House appears, and the Hammer survives. Try with one Wood missing: nothing is spent. Add it and drag again.

> **Pitfall:** Direction matters: drag Hammer onto Foundation. If you configured an empty Dragged Item pool, use **Clear empty branch**; an empty configured pool blocks the interaction.

Next: [Outcomes](../outcomes.md) · [Lines and actions](../gameplay.md)

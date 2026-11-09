# Water a hedge with a reusable pitcher

This example uses the pitcher interactions from Mini. An **Empty Painted Pitcher** fills at a **Dew Spring**. Carry the water to a **Round Hedge** and the hedge blooms. The empty pitcher drops nearby so you can use it again.

## Fill the pitcher

1. Create the empty and full pitcher forms and **Dew Spring** as separate [Items](../../glossary.md#item).
2. On the empty pitcher, add **Behavior → [Apply](../../glossary.md#apply) → Apply to → Item → Dew Spring**.
3. In **Dragged Item**, add a direct **[Remove](../../glossary.md#remove)**. In **Target Item**, add **[Drop - Local](../../glossary.md#drop) → Painted Pitcher With Water**, quantity **1**. The spring stays in place.

## Spend the water

1. Create **Round Hedge** and **Blooming Round Hedge**. On the full pitcher, add an Apply rule selecting Round Hedge.
2. In **Dragged Item**, add **Remove**. In **Target Item**, add **[Replace](../../glossary.md#replace) → Blooming Round Hedge**, then **Drop - Local → Empty Painted Pitcher**, quantity **1**.

## Try it

Place a spring, an empty pitcher and two plain hedges on the [Board](../../glossary.md#board). Drag the pitcher onto the spring, then the full pitcher onto a hedge. Fill it again and water the other hedge. Each step creates a new pitcher in a free cell near the target. The spring and the first blooming hedge remain where they were.

The two branches settle together. If the whole result cannot fit, the original pitcher and target are still there for another attempt. [See Apply and Receive.](../interactions.md)

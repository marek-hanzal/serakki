# Plant seeds and grow a pumpkin field

Mini's **Scooped Pumpkin Seeds** turn an **Empty Pumpkin Field** into a growing one. Three seconds later, the crop is ripe. The timer belongs to the growing field, so each planting has its own start time.

## Plant the seeds

Create **Scooped Pumpkin Seeds**, **Empty Pumpkin Field**, **Growing Pumpkin Field**, and **Ripe Pumpkin Field** as [Items](../../glossary.md#item). Give the three fields pictures that show the stages clearly.

On the seeds, create **Behavior → [Apply](../../glossary.md#apply) → Apply to → Item → Empty Pumpkin Field**. In **Dragged Item**, add a direct **[Remove](../../glossary.md#remove)**. In **Target Item**, add a direct **[Replace](../../glossary.md#replace) → Growing Pumpkin Field**. One drop spends the seeds and plants the crop in the field's cell.

## Grow once

On Growing Pumpkin Field, add an [Interval](../../glossary.md#interval) with **Period (mm:ss) → 3**. Under **View outcomes**, add **Remove**, then **[Drop - Local](../../glossary.md#drop) → Ripe Pumpkin Field**, quantity **1**. This is the sequence used in Mini. Removing the growing field ends its timer and frees its cell for the ripe crop. A single Replace is also enough when you want to guarantee a same-cell change.

## Try it

Plant two fields a second apart on the live [Board](../../glossary.md#board). Each ripens after its own three seconds of local simulation. The ripe form stays ripe. To add harvesting, give it a recipe that drops a Pumpkin and replaces the field with Empty Pumpkin Field so the cycle can begin again.

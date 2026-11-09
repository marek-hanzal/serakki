# Mine a finite deposit

Give each rock its own stock of ore. A successful mining job produces one Ore and spends one unit. When the stock runs out, the rock turns into an Empty deposit.

This setup uses the same per-rock stock idea as Mini's **Rocks** Item. The mining recipe and depletion timer below are a small example you can build on any Board.

## Give the rock three units

1. In **[Counters](../../glossary.md#counter)**, create **Ore remaining**. On the **Deposit** Item, add it under **Initial Counters** with Initial **3**, Minimum **0**, Maximum **3**.
2. Create **Ore** and **Empty deposit** as separate [Items](../../glossary.md#item). Give Empty deposit no mining recipe.

## Mine one unit at a time

1. On Deposit, add a [Production recipe](../../glossary.md#production-recipe) named **Mine ore** with **Duration (mm:ss) → 1**. Set **[Available](../../glossary.md#available)** to **Counter Value — Self → Ore remaining**, with an inclusive minimum of **1**.
2. In **View outcomes**, add **Counter → Ore remaining → Change −1**, then **[Drop - Local](../../glossary.md#drop) → Ore**, with both quantity bounds **1**. Set Deposit's **[Primary activation](../../glossary.md#primary-activation) → Action**.
3. Add a one-second **[Interval](../../glossary.md#interval)** on Deposit. Its Available condition checks Ore remaining with an inclusive maximum of **0**. Set its Outcome to **[Replace](../../glossary.md#replace) → Empty deposit**.

## Try it

Paint two deposits onto the [Board](../../glossary.md#board). Mine one three times, with room for each Ore. Only that deposit empties, on its next eligible interval pulse. At zero it already refuses new work. Fill the output area before a completion to see the paid [Job](../../glossary.md#job) wait while its stock stays unchanged. Free a cell and the Ore and stock change settle together.

The timer checks the value after the mining attempt. A Condition on a later sibling [Outcome](../../glossary.md#outcome) would still see the starting value for that attempt. [See Outcome ordering.](../outcome-flow.md)

# Pause a workbench when its saw leaves

Mini's **Carpenter's Workbench** starts cutting when the carpenter has Focus and the Hand Saw is in the room. The saw can move around or be used elsewhere. When it leaves, the paid job waits.

## Give the bench one recipe

1. Create **Focus** and **Fatigue** in **[Counters](../../glossary.md#counter)**. On **Carpenter's Workbench**, set their Initial Counters to **8** and **0** respectively, both with bounds **0–10**.
2. Create **Hand Saw**, **Planks**, and **Timber Brace**. Add **Cut A Timber Brace** to the bench's [Production](../../glossary.md#production), with **Duration (mm:ss) → 2** and one [material Input](../../glossary.md#input) for **Planks**, quantity **1**, **Search area → Far**.
3. Set **[Available](../../glossary.md#available)** to **Counter Value — Self → Focus**, with inclusive minimum **1**. Set **[Run while](../../glossary.md#run-while)** to **Item exists → Hand Saw → Search area Far**.
4. Add the [Outcomes](../../glossary.md#outcome) in order: **Counter → Focus → Change −1**, **[Drop - Local](../../glossary.md#drop) → Timber Brace** (quantity **1**), **Counter → Fatigue → Change 1**.

## Try it

Place a bench, Planks and a Hand Saw in one [Space](../../glossary.md#space), with the saw next to the bench. For a quick one-room test, change the saw rule’s reach from **Far** to **Close**. Start **Cut A Timber Brace** in **Manual** timing on the [Board](../../glossary.md#board). The Planks disappear at start. Tick partway through, move the saw two cells away, and tick again. Progress waits. Bring a Hand Saw next to the bench, tick to completion, and check for one brace, Focus **7** and Fatigue **1**.

In Mini, **Far** covers every other cell in the room. With that reach, carrying the saw into another room or an Inventory pauses the job. The Rule accepts any matching live saw. Simply holding the original saw still leaves it visible to the Rule. [See reusable tools.](../inputs.md)

# Influences: conditional changes

**An Influence changes a Production's work duration when a Condition passes at job start.** Add it directly to that Production; its Condition belongs to the same Item.

| Add it to | Supported changes | Use it for |
| --- | --- | --- |
| **Production → Duration influences** | **Multiply duration**, **Add time** | Tired workers, faster work in sunlight, a slow damaged machine. |

Open **View duration influences** in that Production. The separate list offers **Create influence**, duplicate, remove, and reorder controls. Choose a supported change when creating an entry; select an existing row to open its full configuration in the next pane. Its **Condition** opens the Rules panel. Each entry belongs to that Production; other entries can share its Condition. All edits remain part of the Item’s Save and Discard.

## Make fatigue slow work

1. Give the worker a [Fatigue Counter](counters.md): Name `fatigue`, Initial **0**, Minimum **0**, Maximum **10**.
2. Under **Behavior → Production**, create **Work** and **Rest** Productions with a nonzero duration. Give Work a Counter Outcome adding **2** Fatigue and Rest one subtracting **3**. Set **Item → Item interface → Production** so both actions are shown.
3. In the **Work** Production, choose **View duration influences → Create influence → Multiply duration**. Name it **Tired work**, then choose **Condition → Set up rules**.
4. Choose **Counter Value — Self** in the Rules panel. Choose **Fatigue**, **Minimum value → 6**, **Lower comparison → At least**. Return to the Influence and set its multiplier to **2**.
5. Leave Rest without this change. Save.

**Try it:** complete Work three times, then start it again. At Fatigue 6, the next job takes twice as long. Rest lowers fatigue; once below 6, future Work returns to its ordinary duration.

> **Duration is captured when a job starts.** Becoming tired or resting during that job does not retime it. Its result can affect the next job.

## Combine changes

Active multipliers combine first; fixed adjustments follow. A 10-second job with **×2** and **Add time → 3 seconds** takes 23 seconds. Duration cannot fall below zero.

Counter limits are fixed on the Item definition, not changed by Influences. Use explicit Counter Outcomes to damage, heal or restore an existing instance.

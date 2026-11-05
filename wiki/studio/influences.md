# Influences: conditional changes

**An Influence changes a setting while a Condition passes.** Add it directly to the Production or Counter it should change; its Condition belongs to the same Item.

| Add it to | Supported changes | Use it for |
| --- | --- | --- |
| **Production → Influences** | **Multiply duration**, **Add time** | Tired workers, faster work in sunlight, a slow damaged machine. |
| **Counter → Influences** | **Multiply minimum / maximum**, **Adjust minimum / maximum** | An injury lowers maximum Health; a nearby power source raises capacity. |

Open **View influences** in that Production’s or Counter’s **Influences** section. The separate list offers **Create influence**, duplicate, remove, and reorder controls. Choose a supported change when creating an entry; select an existing row to open its full configuration in the next pane. Its **Condition** opens the Item’s shared Conditions list and editor in further panes. Each entry belongs to that Production or Counter; other entries can share its Condition. All edits remain part of the Item’s Save and Discard.

## Make fatigue slow work

1. Give the worker a [Fatigue Counter](counters.md): Name `fatigue`, Initial **0**, Minimum **0**, Maximum **10**.
2. Under **Behavior → Production**, create **Work** and **Rest** Productions with a nonzero duration. Give Work a Counter Outcome adding **2** Fatigue and Rest one subtracting **3**. Set **Item → Item interface → Production** so both actions are shown.
3. In the **Work** Production, choose **View influences → Create influence → Multiply duration**. Name it **Tired work**, open its Condition and choose **Create condition → Tired**.
4. Open **View rule groups**, create and name a group, then use **View rules → Create rule → Counter Value — Self**. Choose **Fatigue**, **Minimum value → 6**, **Lower comparison → At least**. Return to the Influence and set its multiplier to **2**.
5. Leave Rest without this change. Save.

**Try it:** complete Work three times, then start it again. At Fatigue 6, the next job takes twice as long. Rest lowers fatigue; once below 6, future Work returns to its ordinary duration.

> **Duration is captured when a job starts.** Becoming tired or resting during that job does not retime it. Its result can affect the next job.

## Change a Counter’s capacity

For an injured creature, make a Condition such as **Poison nearby**. Open a Health Counter whose base Maximum is **10**, then choose **View influences → Create influence → Multiply maximum**. Select that Condition and set the multiplier to **0.5**. While active, its maximum becomes **5** and excess Health clips to 5.

Removing the poison restores the limit to 10, but does not heal the lost points. Use a Counter Outcome to heal. Only influence a bound the Counter actually defines, and keep every combination of limits valid.

## Combine changes

Active multipliers combine first; fixed adjustments follow. A 10-second job with **×2** and **Add time → 3 seconds** takes 23 seconds. Duration cannot fall below zero.

Counter limits update during simulation. When a Counter Condition controls its own limits, the changed value may affect the next update. Test both entering and leaving that Condition; avoid alternating limits that keep switching each other on and off.

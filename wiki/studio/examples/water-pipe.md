# Fill a water pipe

Paint a row of pipes that fills one segment per second from a water source on its left.

## Create the Items

Start with [Studio setup](../overview.md). Use distinct dry and wet Artwork. **Filling pipe** can reuse the dry Artwork and show its countdown with **Board progress → Default**.

| Item | Group |
| --- | --- |
| Water source | water-fed |
| Dry pipe | — |
| Filling pipe | — |
| Wet pipe | water-fed |

On **Water source**, open **Explore → Group**. Under **Groups**, type **water-fed**, and choose **Create group**. Give **Wet pipe** the same group. Save both.

## Set it up

1. Edit **Dry pipe → Behavior → Reactions**, choose **Create reaction** and name it **Fill when supplied**. Open **Condition → Set up rules → Pattern**.
2. Select the **Left** cell. Set **Requirement → Item**, then **Select → Group → water-fed**. Leave every other cell ignored.
3. In **Fill when supplied**, choose **View lines → Create Line** and name it **Start filling**. Add **Replace → Filling pipe** under **Direct outcomes** and save.
4. On **Filling pipe**, open **Behavior → Lifetime → Enable** and enter **1** in **Duration (mm:ss)**. Choose **View lines → Create Line** and name it **Finish filling**. Add **Replace → Wet pipe** under **Direct outcomes** and save.

Only the source and wet pipes belong to **water-fed**. The source starts the first countdown, then each newly wet pipe starts the countdown to its right.

## Try it

Place this row and open Board in **Default** mode:

**Water source → Dry pipe → Dry pipe → Dry pipe**

Watch the pipes turn wet from left to right, one second apart. Try the layout again with a gap. Filling stops at the gap.

### Make it drain too

On **Wet pipe**, add a Reaction with the same left-neighbor Pattern. Set its Rule to **Must not be met** and use **Replace → Dry pipe**. Once the row is wet, move the water source away in the live Board. This Reaction can drain the connected row in one simulation step.

Next: [Rules and Conditions](../rules.md) · [Lines and actions](../gameplay.md)

# Fill a water pipe

Each dry pipe checks its left neighbor once per eligible second. A water source starts the row filling.

## Create the Items

Start with [Studio setup](../overview.md). Use distinct dry and wet Artwork.

| Item | Group |
| --- | --- |
| Water source | water-fed |
| Dry pipe | — |
| Wet pipe | water-fed |

On **Water source**, open **Explore → Group**. Under **Groups**, type **water-fed**, and choose **Create group**. Give **Wet pipe** the same group. Save both.

## Set it up

1. Edit **Dry pipe → Behavior → Interval → Create interval** and set **Period (mm:ss) → 1**. Open **Available → Set up rules → Pattern**.
2. Select the **Left** cell. Set **Requirement → Item**, then **Select → Group → water-fed**. Leave every other cell ignored.
3. Choose **View outcomes → Create outcome → Replace**. Select **Item → Wet pipe** and save.

Only the source and wet pipes belong to **water-fed**. A dry segment checks its left neighbor on each pulse. Once it turns wet, the next segment can fill on a later pulse. The new identity starts its own clocks from a full period.

## Try it

Place this row and open Board in **Default** mode:

**Water source → Dry pipe → Dry pipe → Dry pipe**

Watch the wet front progress from left to right. The ordinary owner order and timer phases determine which eligible pulse fills the next segment; the whole row does not settle through a hidden cascade. Try a gap: filling stops there.

### Make it drain too

On **Wet pipe**, add a one-second Interval with the same left-neighbor Pattern as **Available**. Set its Rule to **Must not be met** and use **Replace → Dry pipe**. Once the row is wet, move the source away. Drainage progresses through ordinary pulses as each segment loses its wet neighbor. Replace retires the old timer; it never reuses time from that identity.

Next: [Rules and Conditions](../rules.md) · [Lines and actions](../gameplay.md)

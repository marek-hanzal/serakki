# A wolf chooses its prey

Let each wolf choose cows or sheep, show its hunting state, and return to its ordinary form when that kind of prey disappears.

## Create the Items

Start with [Studio setup](../overview.md). Create these five Items. Give the three wolf forms distinct Artwork so the player can see what each wolf is doing.

| Item | Role |
| --- | --- |
| Wolf | Chooses its next hunt |
| Wolf hunting cows | Follows cows |
| Wolf hunting sheep | Follows sheep |
| Cow | One kind of prey |
| Sheep | Another kind of prey |

Place **Wolf** in your starting layout. Its two hunting forms are the states it can enter through Replace.

## Choose a hunt

1. On **Wolf**, open **Behavior → Interval** and choose **Create interval**. Enter **1** in **Period (mm:ss)**.
2. Next to **View outcomes**, click **Clear** to choose the plan type. Choose **Weighted sets → Create outcome set → Direct outcomes**.
3. On this set, open **Available → Set up rules → Item exists**. Select **Cow** and **Search area → Any**. Add **Replace → Wolf hunting cows** to the set's Outcomes.
4. Create another direct set. Require **Item exists → Sheep**, **Search area → Any**, and add **Replace → Wolf hunting sheep**.
5. Set both **Set weight** values to **1** and save.

With both kinds present, either hunt can be selected with equal weight. With only cows present, the cow set is eligible. Each wolf makes its own choice.

## Follow and catch cows

On **Wolf hunting cows**:

1. Create an **Interval** with **Period (mm:ss) → 0.5**.
2. Open **View outcomes → Create outcome → Move**. Set **Destination → Target** and select **Item → Cow**.
3. Open **Behavior → Apply**, choose **Create Apply rule**, and set **Apply to → Item → Cow**.
4. In **Target Item**, choose **Set up outcomes → Direct outcomes → Create outcome → Remove**. Save.

The wolf takes a step toward a reachable cow on each pulse. At contact, Apply removes that cow. The wolf keeps its hunting form and can approach another cow.

## Return when the hunt ends

1. On **Wolf hunting cows**, open **Behavior → Reactions** and create **No cows left**.
2. Open **Condition → Set up rules → Item exists**, select **Cow** and **Search area → Any**. Set **Must not be met**.
3. Choose **Set up outcomes → Direct outcomes → Create outcome → Replace** and select **Wolf**. Save.
4. Give **Wolf hunting sheep** the same movement, Apply and return setup, selecting **Sheep** in each place.

Each hunting form keeps its chosen kind of prey until all of that kind have disappeared from its Space. The ordinary Wolf can then choose again on its next Interval pulse.

## Try it

Place two Wolves, two Cows and a Sheep on an open Board, then use **Default** timing.

- Watch each wolf enter a visible hunting form and approach its chosen kind.
- Remove one Cow. A cow-hunting wolf keeps hunting while the other Cow remains.
- Remove the last Cow. Cow-hunting wolves return to **Wolf** and can choose Sheep on their next pulse.
- Clear all prey. Wolves return to their ordinary form and wait for a new hunt.

Move selects a reachable individual on each pulse. The hunting form holds the choice of species.

**Replace starts a fresh instance in the same cell.** Counters start at their Initial values and timers start fresh on every form change. Use this example for creatures whose state is fully described by their current form.

Next [Movement](../movement.md) · [Apply / Receive](../interactions.md) · [Replace](../item-lifecycle.md)

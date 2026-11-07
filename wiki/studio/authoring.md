# Items and Spaces

An **Item** is a reusable design. Each copy you place on a Board has its own state. A **Space** supplies a Board and its starting arrangement.

## Make an Item

1. Open **Items**, create an Item, and enter its **Title**.
2. Choose a picture in **Visuals → Artwork**.
3. Use **View counters** in **Item** for values. Open **Available**, **Condition** or **Visible** where a behavior needs a requirement.
4. Use **Behavior** for Apply / Receive rules, Production, timers, and Reactions.
5. **Save** before testing.

Create separate Item designs for forms such as **Lever off / Lever on** or **Dry pipe / Wet pipe**. A [Replace Outcome](outcomes.md#change-items) can switch between them.

Replace creates a fresh copy and resets its state. For a picture change that should keep health, work, and Inventory contents, use [conditional Materials](materials.md#change-appearance-with-a-condition) on one Item instead.

## Put it in a Space

1. Open **Spaces** and create or edit a Space.
2. Set its Board size.
3. In the Space’s **Board** section, choose **Paint Item** and an **Item brush**, then paint the starting cells.
4. **Save** the Space. Open Studio’s **Board**, select that Space, and keep timing on **Default** to try it.

Use Item Intervals to [bring a meadow to life](examples/living-space.md).

## Draw a playable shape

The Space Board’s tools share one layout:

| Tool | Use it to |
| --- | --- |
| **Move** | Drag an Item; occupied cells swap when both placements are valid. |
| **Paint Item** | Paint repeated copies with the selected Item brush. Painting an occupied cell replaces its starting placement. |
| **Erase Items** | Clear starting placements. |
| **Disable cells / Enable cells** | Draw the playable outline and holes. |

Disabling a cell keeps its Item visible as a dim guide until Save, which removes placements on disabled cells. Enable the cell again before saving to keep its Item. Shrinking dimensions does not silently discard misplaced starting Items.

The grid fits the available width and height; its tools scroll separately. If the grid moves or changes size while you paint or move an Item, start a new drag to continue. Cells you already painted stay as they are.

In **General**, a preview shows your Space at noon with its chosen Atmosphere and starting Items. While editing, it follows your draft without running the game. Items use their base appearance; guides on disabled cells stay in the Board editor.

> **A picture is not a rule.** A pipe drawn with an inlet on its left still needs a Pattern that checks the Left cell. Rotating the artwork does not rotate that Pattern.

## Reuse a group

Add shared group names through the Item’s **Explore → Group** section. A Rule or material selector can then accept any member: for example, both **Water source** and **Wet pipe** can belong to **water-fed**.

Items can belong to several groups. Names are case-sensitive, so **wood** and **Wood** are different groups. Groups select designs; they do not combine placed Items into one object.

[Try the pipe example.](examples/water-pipe.md)

General Item selectors offer **Item**, **Group** and explicit **Any**. Any matches a present Item in the selected population; it does not expand reach or include empty Pattern cells. Production allocates distinct material identities across its Inputs, including overlapping selectors. Spawn and Replace still choose one exact output Item; Order keeps its exact definition namespace; Counter actions use exact Self.

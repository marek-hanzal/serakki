# Items and Spaces

An **Item** is a reusable design. Each copy you place on a Board has its own state. A **Space** supplies a Board and its starting arrangement.

## Make an Item

1. Open **Items**, create an Item, and enter its **Title**.
2. Choose a picture in **Visuals → Artwork**.
3. Use **Logic** for requirements, values, and reusable Lines.
4. Use **Behavior** for Merges, Production, timers, and Reactions.
5. **Save** before testing.

Create separate Item designs for forms such as **Lever off / Lever on** or **Dry pipe / Wet pipe**. A [Replace Outcome](outcomes.md#change-items) can switch between them.

## Put it in a Space

1. Open **Spaces** and create or edit a Space.
2. Set its Board size.
3. In the Space’s **Board** section, choose **Paint Item** and an **Item brush**, then paint the starting cells.
4. **Save** the Space. Open Studio’s **Board**, select that Space, and keep timing on **Default** to try it.

A Space can also own **Reactions, Interval, and Lifetime**. Use its own Lines and requirements to [make the room act](examples/living-space.md).

> **A picture is not a rule.** A pipe drawn with an inlet on its left still needs a Pattern that checks the Left cell. Rotating the artwork does not rotate that Pattern.

## Reuse a group

Add shared group names through the Item’s **Explore → Group** section. A Rule or material selector can then accept any member: for example, both **Water source** and **Wet pipe** can belong to **water-fed**.

[Try the pipe example.](examples/water-pipe.md)

# Build a house with a hammer

Drag Hammer onto Foundation to [Order](../../glossary.md#order) its **Build house** [Production](../../glossary.md#production).

Create **Hammer**, **Foundation**, **House**, **Wood**, and **Stone** using [Studio setup](../overview.md).

## Set it up

1. Edit **Foundation → [Production](../../glossary.md#production)** and create **Build house** with zero Duration.
2. Add [Material Inputs](../../glossary.md#input) for two Wood and one Stone with [Search area](../../glossary.md#search-area) **Close**.
3. Add **[Replace](../../glossary.md#replace) → House** to its [Outcomes](../../glossary.md#outcome) and save.
4. Edit **Hammer → Behavior → [Apply](../../glossary.md#apply)**, create a rule and select **Foundation**.
5. In **Target [Item](../../glossary.md#item)**, open Outcomes, choose **[Direct outcomes](../../glossary.md#direct-outcomes)** and add **[Order](../../glossary.md#order) → [Self](../../glossary.md#self) → Build house**.
6. Save and test with Hammer, Foundation, two Wood and one Stone around Foundation.

Order starts Foundation only when the complete [Board](../../glossary.md#board) supply is ready. Start consumes all inputs atomically; completion then replaces Foundation with House. A refused attempt retains no request. Hammer survives.

With one Wood missing, the attempt leaves Foundation and its materials in place. Add the missing Wood beside Foundation, then drag Hammer onto it again. See [Order start and completion](../orders.md#start-and-completion).

Next [Outcomes](../outcomes.md) · [Production](../gameplay.md)

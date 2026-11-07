# Build a house with a hammer

Drag Hammer onto Foundation to Order its **Build house** Production.

Create **Hammer**, **Foundation**, **House**, **Wood**, and **Stone** using [Studio setup](../overview.md).

## Set it up

1. Edit **Foundation → Production** and create **Build house** with zero Duration.
2. Add Material Inputs for two Wood and one Stone with Search area **Close**.
3. Add **Replace → House** to its Outcomes and save.
4. Edit **Hammer → Behavior → Apply**, create a rule and select **Foundation**.
5. In **Target Item**, open Outcomes, choose **Direct outcomes** and add **Order → Self → Build house**.
6. Save and test with Hammer, Foundation, two Wood and one Stone around Foundation.

Order starts Foundation only when the complete Board supply is ready. Start consumes all inputs atomically; completion then replaces Foundation with House. A refused attempt retains no request. Hammer survives.

With one Wood missing, the attempt leaves Foundation and its materials in place. Add the missing Wood beside Foundation, then drag Hammer onto it again. See [Order start and completion](../orders.md#start-and-completion).

Next [Outcomes](../outcomes.md) · [Production](../gameplay.md)

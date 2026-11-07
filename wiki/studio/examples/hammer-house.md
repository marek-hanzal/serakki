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

The accepted Order enters Foundation's queue. Production consumes the complete Board supply when work starts, then replaces Foundation with House. Hammer survives.

With one Wood missing, the accepted request waits for that ingredient. Add it beside Foundation to let work start. See [Order admission and completion](../orders.md#acceptance-is-not-completion).

Next [Outcomes](../outcomes.md) · [Production](../gameplay.md)

# Actions and timing

Choose how an Item acts, then author its Outcomes. **Production** adds a recipe, Inputs and work duration. **Intervals**, **Reactions** and **Apply / Receive** run Outcomes directly.

## Choose a trigger

| Use | When it runs | A good fit |
| --- | --- | --- |
| **Production** | The player starts a job. Production owns its recipe and duration. | Cook food or craft a tool. |
| **Interval** | Repeated attempts, separated by the chosen duration. | Grow fruit or make a creature wander. |
| **Reaction** | A Condition becomes true and has not completed this activation. | Open a door when a lever is pulled. |
| **Apply / Receive** | An Item is dropped onto a matching Item. | Use a hammer on a foundation. [See selection and failure rules.](interactions.md) |

Gameplay belongs to Items. Place an Item such as a burrow, beacon or controller in a Space to make that place active.

[Add a rabbit spawner with an Item Interval.](examples/living-space.md)

## Configure a Reaction

Open **Behavior → Reactions** on an Item. Select a row or choose **Create reaction** to open the editor next to the list. Set its **Name** and trigger **Condition**. An optional **Available** Condition makes the Reaction wait while that requirement is false.

Choose **Set up outcomes**, then **Direct outcomes**, **Rolls**, or **Weighted sets**. Add results through **Create outcome**.

**A Reaction runs once per activation.** A Condition staying true keeps a completed Reaction settled. It must become false before that Reaction can rearm.

## Configure an Interval

Open **Behavior → Interval → Create interval** and enter its **Period (mm:ss)**. The new Interval starts with an empty direct sequence. Open **View outcomes → Create outcome** to add its action.

For **Rolls** or **Weighted sets**, click **Clear** beside **View outcomes** and choose the plan type. Each weighted set has its own weight and optional Available Condition. An empty direct set is an idle alternative.

The Interval's **Available** Condition gates each pulse. A failed requirement spends that pulse; the clock continues to its next period. Several Intervals on one Item each have their own period and run in list order when due.

## Configure Production

Open **Behavior → Production → Enable → View Production Lines → Create Production action**. Choose **Outcomes** for a zero-duration recipe with an empty direct sequence, or **Line** to start a timed recipe with Inputs. Both create a Production recipe.

Each recipe has a fixed **Duration**, **Available**, **Run while** and **Visible**. Start captures its duration. Available is required only to start. Run while is required to start and continue work; work pauses while false and resumes when true. Visible controls display. Leave a Condition unset to permit it.

Select a row in **View Production Lines** to open its recipe and work settings. Create, duplicate, remove and reorder recipes from the list.

A blocked action follows its trigger's timing. Ready Production retains earned work; an Interval tries again at the next period. To stop an Item's intervals, use Replace to enter another Item phase. For example, a dry seed has no interval; watering replaces it with a growing seed, whose growth interval replaces it with a plant. [Compare rollback and retry policies.](outcome-flow.md#what-happens-after-a-block)

## Present the action to the player

In the Item’s **Item** section, choose **Item interface**:

| Interface | What the player opens |
| --- | --- |
| **Detail** | Information about the Item. |
| **Action** | The Item’s single Production recipe. Requires exactly one recipe. |
| **Production** | The full visible set of Production choices. |

**Primary activation → Open** opens that interface. **Action** tries the Item’s single recipe directly and opens the interface if it cannot start. Either Action setting requires exactly one Production recipe. Choose the **Production** interface and **Open** activation when players need several explicit recipe choices. New Items start with **Detail** and **Open**.

Each Production has its own **Duration**, and its **Interface → Simple** hides ingredients while keeping their requirements. Start requires an idle owner and complete inputs; a refused click retains no future intent. **Visible** controls visibility; that Production’s **Available** permits start and **Run while** also controls continued work. The Item’s progress setting controls the Board indicator, not its timers.

[Restrict a workbench to the workshop.](examples/workshop-only.md)

[Progress from manual clicks to tickets and factory automation.](examples/production-orders.md)

[Choose an Outcome](outcomes.md) · [Build a complete example](patterns.md)

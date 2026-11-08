# Actions and timing

Choose how an [Item](../glossary.md#item) acts, then author its [Outcomes](../glossary.md#outcome). **[Production](../glossary.md#production)** adds a recipe, [Inputs](../glossary.md#input) and work duration. **[Intervals](../glossary.md#interval)** and **[Apply](../glossary.md#apply) / [Receive](../glossary.md#receive)** run Outcomes directly.

## Choose a trigger

| Use | When it runs | A good fit |
| --- | --- | --- |
| **[Production](../glossary.md#production)** | The player starts a job. Production owns its recipe and duration. | Cook food or craft a tool. |
| **[Interval](../glossary.md#interval)** | Repeated attempts, separated by the chosen duration. | Grow fruit or make a creature wander. |
| **[Apply](../glossary.md#apply) / [Receive](../glossary.md#receive)** | An [Item](../glossary.md#item) is dropped onto a matching Item. | Use a hammer on a foundation. [See selection and failure rules.](interactions.md) |

Gameplay belongs to Items. Place an Item such as a burrow, beacon or controller in a [Space](../glossary.md#space) to make that place active.

[Add a rabbit spawner with an Item Interval.](examples/living-space.md)

## Configure an Interval

Open **Behavior → [Interval](../glossary.md#interval) → Create interval** and enter its **Period (mm:ss)**. The new Interval starts with an empty [direct sequence](../glossary.md#direct-outcomes). Open **View outcomes → Create outcome** to add its action.

For **[Rolls](../glossary.md#roll-and-chance)** or **[Weighted sets](../glossary.md#weighted-sets)**, click **Clear** beside **View outcomes** and choose the plan type. Each weighted set has its own weight and optional [Available](../glossary.md#available) [Condition](../glossary.md#condition). An empty direct set is an idle alternative.

The Interval's **Available** Condition gates each pulse. A failed requirement spends that pulse; the clock continues to its next period. Several Intervals on one [Item](../glossary.md#item) each have their own period and run in list order when due.

Use a conditional Interval to open a door when a lever is on. On each pulse, check the lever and [Replace](../glossary.md#replace) the closed door with its open form. The retired closed door ends that timer. A surviving owner repeats after success, so use a consumed ticket, a real [Counter](../glossary.md#counter) or an explicit phase when behavior should end. Chained changes take their ordinary pulses; a newly created owner starts with a full period.

## Configure Production

Open **Behavior → [Production](../glossary.md#production) → Enable → View [Production Lines](../glossary.md#production-recipe) → Create Production recipe**. The new recipe has zero duration, no [Inputs](../glossary.md#input) and an empty [direct sequence](../glossary.md#direct-outcomes). Add its [Outcomes](../glossary.md#outcome) through **View outcomes → Create outcome**, then set ingredients and duration if needed.

Each recipe has a fixed **Duration**, **[Available](../glossary.md#available)**, **[Run while](../glossary.md#run-while)** and **[Visible](../glossary.md#visible)**. Start captures its duration. Available is required only to start. Run while is required to start and continue work; work pauses while false and resumes when true. Visible controls display. Leave a [Condition](../glossary.md#condition) unset to permit it.

Select a row in **View Production Lines** to open its recipe and work settings. Create, duplicate, remove and reorder recipes from the list.

A blocked action follows its trigger's timing. Ready Production retains earned work; an [Interval](../glossary.md#interval) tries again at the next period. To stop an [Item](../glossary.md#item)'s intervals, use [Replace](../glossary.md#replace) to enter another [Item phase](../glossary.md#item-phase). For example, a dry seed has no interval; watering replaces it with a growing seed, whose growth interval replaces it with a plant. [Compare rollback and retry policies.](outcome-flow.md#what-happens-after-a-block)

## Present the action to the player

In the [Item](../glossary.md#item)’s **Item** section, choose **[Item interface](../glossary.md#item-interface)**:

| Interface | What the player opens |
| --- | --- |
| **Detail** | Information about the Item. |
| **[Action](../glossary.md#action)** | The Item’s single [Production recipe](../glossary.md#production-recipe). Requires exactly one recipe. |
| **[Production](../glossary.md#production)** | The full visible set of Production choices. |

**[Primary activation](../glossary.md#primary-activation) → Open** opens that interface. **Action** tries the Item’s single recipe directly and opens the interface if it cannot start. Either Action setting requires exactly one Production recipe. Choose the **Production** interface and **Open** activation when players need several explicit recipe choices. New Items start with **Detail** and **Open**.

Each Production has its own **Duration**, and its **Interface → Simple** hides ingredients while keeping their requirements. Start requires an idle owner and complete inputs; a refused click retains no future intent. **[Visible](../glossary.md#visible)** controls visibility; that Production’s **[Available](../glossary.md#available)** permits start and **[Run while](../glossary.md#run-while)** also controls continued work. The [Board](../glossary.md#board) shows timed Production progress automatically.

[Restrict a workbench to the workshop.](examples/workshop-only.md)

[Progress from manual clicks to tickets and factory automation.](examples/production-orders.md)

[Choose an Outcome](outcomes.md) · [Build a complete example](patterns.md)

# Actions and timing

A **Line** says what a recipe needs and what it does. Production owns its recipes; timers can choose Lines or run Outcomes directly. Reactions and Apply / Receive participants run Outcomes directly.

## Choose a trigger

| Use | When it runs | A good fit |
| --- | --- | --- |
| **Production** | The player starts a job. Production owns its recipe and duration. | Cook food or craft a tool. |
| **Interval** | Repeated attempts, separated by the chosen duration. | Grow fruit or make a creature wander. |
| **Reaction** | A Condition becomes true and has not completed this activation. | Open a door when a lever is pulled. |
| **Apply / Receive** | An Item is dropped onto a matching Item. | Use a hammer on a foundation. [See selection and failure rules.](interactions.md) |

On **Items**, open **Behavior → Interval**, create an Interval and set its period. The column Flow keeps the list, selected Interval and its action together. **On pulse** chooses **Lines** or **Outputs**. Lines can require Inputs and are selected by weight; direct Outputs support sequences, rolls and weighted sets. Every pulse is one atomic attempt.

## Let the Space act

A Space can run **Reactions** with its own Outcomes. Open a Space Condition from the field where it is used. Use these triggers for wildlife, room-wide puzzles, or events without a helper Item.

| Trigger | Space behavior |
| --- | --- |
| **Reaction** | Wait for its Condition and optional Available gate; apply Outcomes once per activation. |

Space Reactions can create Items, change Counters on selected Items, or change the world. They cannot change Self: a Space has no acting Item. Each initialized room runs independently, including offscreen; leaving and returning preserves its activations.

[Add a rabbit spawner and make a Space react to a beacon.](examples/living-space.md)

## Configure a Reaction

Open **Behavior → Reactions** on an Item or **Reactions** on a Space. Select a row or choose **Create reaction** to open the editor next to the list. Set its **Name** and trigger **Condition**. An optional **Available** Condition makes the Reaction wait while that requirement is false.

Choose **Set up outcomes**, then **Direct outcomes**, **Rolls**, or **Weighted sets**. Add results through **Create outcome**. Reactions have no Lines, material Inputs, or Counter costs.

## Configure a Line

For an Interval recipe, create an entry, set its period and open **On pulse**. Pick **Lines** when setting up the action, then choose **Create Line**. Set these fields in the Line editor.

- **Name:** what the action does.
- **Inputs:** what it consumes, reserves, or pays.
- **Outcomes:** the changes it makes.

Each timer Line candidate has its own optional **Available** Condition and **Weight**. Leave Available unset to require only ready Inputs. Apply / Receive may also put an Available Condition on the whole interaction, evaluated for its owning Item.

Create timed **Production Lines** in **Behavior → Production**. Each Line has a recipe, fixed work duration, **Available** and **Visible**. Starting a Job captures that duration. Available controls admission and continued pause/resume; Conditions do not change its speed. Visible controls display. Leaving either Condition unset permits it.

Set the shared **Queue capacity** on the Production page. **View Production Lines** opens the list in a separate pane. Select a row to open its recipe and work settings. Create, duplicate, remove and reorder Production Lines from the list.

> **A Reaction runs once per activation.** A Condition staying true does not make it repeat. It must become false before the Reaction can rearm. Use Interval for repeated attempts.

A blocked action follows its trigger's timing. Ready Production retains earned work; an Interval tries again at the next period. To stop an Item's intervals, use Replace to enter another Item phase. For example, a dry seed has no interval; watering replaces it with a growing seed, whose growth interval replaces it with a plant. [Compare rollback and retry policies.](outcome-flow.md#what-happens-after-a-block)

## Present the action to the player

In the Item’s **Item** section, choose **Item interface**:

| Interface | What the player opens |
| --- | --- |
| **Detail** | Information about the Item. |
| **Simple Production** | The visible **Default** Production action. |
| **Production** | The full visible set of Production choices. |

**Primary activation → Open** opens that interface. **Default Production** tries the default action directly and opens the interface if it cannot start. Choose Default on the intended Production; use the full Production interface when players need several choices.

Each Production has its own **Duration**, **Queue capacity** belongs to Production as a whole, and its **Interface → Simple** hides ingredients while keeping their requirements. **Visible** controls visibility; that Production’s **Available** controls permission. The Item’s progress setting controls the Board indicator, not its timers.

[Restrict a workbench to the workshop.](examples/workshop-only.md)

[Choose an Outcome](outcomes.md) · [Build a complete example](patterns.md)

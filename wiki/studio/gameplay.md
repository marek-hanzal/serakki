# Actions and timing

A **Line** says what an action needs and what it does. Production and Reactions own their recipes. Timers and Apply / Receive participants can also run Outcomes directly.

## Choose a trigger

| Use | When it runs | A good fit |
| --- | --- | --- |
| **Production** | The player starts a job. Production owns its recipe and duration. | Cook food or craft a tool. |
| **Interval** | Repeated attempts, separated by the chosen duration. | Grow fruit or make a creature wander. |
| **Lifetime** | One attempt when its countdown reaches zero. | Turn a burning torch into ash. |
| **Reaction** | A Condition becomes true and has not completed this activation. | Open a door when a lever is pulled. |
| **Apply / Receive** | An Item is dropped onto a matching Item. | Use a hammer on a foundation. [See selection and failure rules.](interactions.md) |

On **Items** and **Spaces**, open **On pulse** in Interval or **On expiry** in Lifetime to choose **Lines** or **Outputs**. **Lines** can require Inputs and are selected by weight. **Outputs** run in order on each pulse or at expiry. The first entry sets the mode, and removing the last entry brings back the choice. Timer Lines take ready Board materials and pay Counter costs atomically with their Outcomes.

## Let the Space act

A Space can run **Reactions, Interval, and Lifetime**, each with its own recipes. Open a Space Condition from the field where it is used. Use these triggers for wildlife, room-wide puzzles, or events without a helper Item.

| Trigger | Space behavior |
| --- | --- |
| **Interval** | Try once each pulse. A blocked pulse is skipped. |
| **Lifetime** | Try once at zero. The room remains active, even if the action fails. |
| **Reaction** | Wait for its Condition and an available Line; finish once per activation. |

Space Lines can consume Board materials or pay Counters on selected Items. They cannot change Self: a Space has no acting Item. Each initialized room runs independently, including offscreen; leaving and returning preserves its timers.

[Make a Space spawn animals and react to a beacon.](examples/living-space.md)

## Configure a Line

Open **Behavior → Reactions** on an Item or **Reactions** on a Space. Select a row or choose **Create reaction** to open the editor next to the list. Set its Condition, then choose **View lines → Create Line**. For an Interval or Lifetime recipe, set the duration and open **On pulse** for Interval or **On expiry** for Lifetime. Pick **Lines** when setting up the action, then choose **Create Line**. Set these fields in the Line editor.

- **Name:** what the action does.
- **Inputs:** what it consumes, reserves, or pays.
- **Outcomes:** the changes it makes.

Each timer or Reaction candidate has its own optional **Available** Condition and **Weight**. Leave Available unset to require only ready Inputs. Apply / Receive may also put an Available Condition on the whole interaction, evaluated for its owning Item.

Create timed **Production Lines** in **Behavior → Production**. Each Line has a recipe, fixed work duration, **Available** and **Visible**. Starting a Job captures that duration. Available controls admission and continued pause/resume; Conditions do not change its speed. Visible controls display. Leaving either Condition unset permits it.

Set the shared **Queue capacity** on the Production page. **View Production Lines** opens the list in a separate pane. Select a row to open its recipe and work settings. Create, duplicate, remove and reorder Production Lines from the list.

> **A Reaction runs once per activation.** A Condition staying true does not make it repeat. It must become false before the Reaction can rearm. Use Interval for repeated attempts.

A blocked action can wait, retry, or lose its attempt depending on its trigger. A ready Production retains earned work; a blocked Lifetime spends its one event. [Compare rollback and retry policies.](outcome-flow.md#what-happens-after-a-block)

## Present the action to the player

In the Item’s **Item** section, choose **Item interface**:

| Interface | What the player opens |
| --- | --- |
| **Detail** | Information about the Item. |
| **Reaction** | Reactions, their status, and requirements. |
| **Simple Production** | The visible **Default** Production action. |
| **Production** | The full visible set of Production choices. |

**Primary activation → Open** opens that interface. **Default Production** tries the default action directly and opens the interface if it cannot start. Choose Default on the intended Production; use the full Production interface when players need several choices.

Each Production has its own **Duration**, **Queue capacity** belongs to Production as a whole, and its **Interface → Simple** hides ingredients while keeping their requirements. **Visible** controls visibility; that Production’s **Available** controls permission. The Item’s progress setting controls the Board indicator, not its timers.

[Restrict a workbench to the workshop.](examples/workshop-only.md)

[Choose an Outcome](outcomes.md) · [Build a complete example](patterns.md)

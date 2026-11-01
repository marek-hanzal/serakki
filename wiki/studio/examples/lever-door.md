# Open a door with a lever

Click a lever; a Reaction changes a closed door into its open form.

## Create the Items

Follow [Studio setup](../overview.md), then create four Items with distinct Artwork:

| Item | Purpose |
| --- | --- |
| Lever off | The player clicks this |
| Lever on | The pulled lever |
| Closed door | Watches the lever |
| Open door | The visible result |

## Set it up

1. Edit **Lever off → Logic → Lines**. Add **Pull**, leaving Inputs empty. Under **Outcomes**, add one set, a **Guaranteed** roll, then **Replace**. Choose **Item → Lever on**.
2. Open **Behavior → Production**, click **Enable**, and add a binding to **Pull**. Set **Duration (seconds)** to **0.1** and select **Default**. In the **Item** section, set **Primary activation → Default Production**.
3. Edit **Closed door → Logic → RuleSets**. Add **Lever pulled** with an **Item exists** Rule: **Item → Lever on**, **Search area → Any**.
4. In **Logic → Conditions**, add **Lever pulled**. Add a **Rule groups** entry selecting that RuleSet.
5. In **Logic → Lines**, add **Open** with a Guaranteed **Replace → Open door** outcome.
6. In **Behavior → Reactions**, add **Open when pulled**. Select Condition **Lever pulled** and add Line **Open**, Weight **1**. Save all Items.

## Try it

Place **Lever off** and **Closed door** in one Space. Open Board in **Default** mode and click the lever. It switches on; the door opens.

> **Pitfall:** Any watches the whole Space. Use Close for a nearby switch. Replace creates fresh copies; an Open door still occupies its cell and does not automatically create a walking path.

Next: [Rules and Conditions](../rules.md) · [Outcomes](../outcomes.md)

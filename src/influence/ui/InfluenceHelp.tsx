import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const InfluenceHelp = {
	general: {
		title: "Building an Influence",
		content: (
			<Markdown>{`
## Name a change you want to reuse

Influences belong to this Item. Open **Logic → Influences** to create and edit them. They use Conditions from this Item’s **Logic → Conditions** section, including changes which have not been saved yet.

An Influence pairs a **Condition** with a reusable **change**. Give it a name that explains the idea, such as **Frost**, **Blessing** or **Pollution**. Wherever it is used, the change applies only when its Condition passes.

For example, frost might make a journey take longer, while a shrine might make a jump require fewer materials. Each place must support the kind of change you choose: a time change affects duration, while a quantity change affects a cost or amount.

Choose a Condition from this Item. Changing that Condition also changes what this Influence requires; other Items keep their own definitions.

## Choose a change

New Influences start without a change. Click **+** on the right of **Change**, then choose what it should do. Opening the menu does not add anything until you choose.

The choice stays fixed while you edit its settings. To choose a different kind of change, remove the current one with the bin, then choose again with **+**. Removing it does not affect the saved Influence until you save; a complete Influence needs one change.

## Time changes

The editor currently offers changes to duration. Material costs and output quantities are examples of other uses for Influences; those change types are not available yet.

### Duration multiplier

A multiplier scales the whole duration. It must be greater than zero.

| Value | A task that normally takes 10 seconds |
| --- | --- |
| 0.5 | Takes 5 seconds — half the time. |
| 1 | Still takes 10 seconds. |
| 2 | Takes 20 seconds — twice the time. |

For example, **Frost** with a multiplier of **2** could double travel time; **Blessing** with **0.8** could reduce it by one fifth.

### Time adjustment

Add or subtract a fixed amount of time. The form uses seconds: **−2.5** shortens a task by two and a half seconds, while **+3** adds three seconds. A fixed change is useful when you want the same amount of time added or removed regardless of the original duration.

A factor of **0.5 ×** halves a 10-second task, while **−0.5 seconds** removes only half a second.

When several time changes apply to the same duration, their multipliers are multiplied together first, then fixed time adjustments are added. For example, a 10-second task with **0.5 ×** and **+3 seconds** takes **8 seconds**. The final duration cannot fall below zero.

## Save and reuse

The Item’s **Save** stores the Influence together with changes in every section. **Discard** restores the saved Item. Editing an Influence updates all of this Item’s Production bindings which use it; it does not change another Item.

To use an Influence, open an Item’s **Production** binding, add a slot with **+** in **Influences**, then choose the Influence in that slot's selector. For example, attach **Pollution** to several crop recipes, then let its Condition detect nearby smoke. Each recipe keeps its own base production time while sharing the slowdown.

Only the Influences assigned to that Production can change its duration. The game checks their Conditions when a job starts and keeps the resulting duration for that job, even if the smoke later clears. **Enable** and **Disable** still control whether work may run; an Influence changes the duration rather than granting permission.

Removing an Influence still assigned to a Production binding must be resolved before Save. Removing an assignment keeps the definition available in this Item.
`}</Markdown>
		),
	},
} satisfies Record<"general", StudioPageHelp.Content>;

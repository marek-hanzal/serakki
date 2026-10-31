import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const InfluenceHelp = {
	general: {
		title: "Building an Influence",
		content: (
			<Markdown>{`
## Name a change you want to reuse

An Influence pairs a **Condition** with a reusable **change**. Give it a name that explains the idea, such as **Frost**, **Blessing** or **Pollution**. Wherever it is used, the change applies only when its Condition passes.

For example, frost might make a journey take longer, while a shrine might make a jump cost fewer Units. Each place must support the kind of change you choose: a time change affects duration, while a Unit change affects a cost or quantity.

Choose an existing Condition. Changing a shared Condition also changes what this Influence requires.

## Choose a change

New Influences start without a change. Click **+** on the right of **Change**, then choose what it should do. Opening the menu does not add anything until you choose.

The choice stays fixed while you edit its settings. To choose a different kind of change, remove the current one with the bin, then choose again with **+**. Removing it does not affect the saved Influence until you save; a complete Influence needs one change.

## Time changes

The editor currently offers changes to duration. Unit costs and quantities are examples of other uses for Influences; those change types are not available yet.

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

**Save** stores the name, Condition and change together. Editing a shared Influence changes its settings everywhere it is used.

These definitions are not yet connected to gameplay, so saving an Influence alone does not change a running game. Every saved Influence currently appears under **Unused**.
`}</Markdown>
		),
	},
	delete: {
		title: "Deleting an Influence",
		content: (
			<Markdown>{`
Delete removes this Influence's name and change. Its Condition and RuleSets stay in the project, so other definitions can keep using them.

For example, deleting **Pollution** leaves the **Smoke nearby** Condition available for another Influence.

There is no Undo after deletion. If you only want a different name, Condition or change, edit the Influence and save it instead.
`}</Markdown>
		),
	},
} satisfies Record<"general" | "delete", StudioPageHelp.Content>;

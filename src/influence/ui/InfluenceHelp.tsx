import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const InfluenceHelp = {
	general: {
		title: "Building an Influence",
		content: (
			<Markdown>{`
## Name a change you want to reuse

An Influence pairs a **Condition** with a change to duration. Give it a name that explains the idea, such as **Lamplight**, **Blessing** or **Pollution**. The change applies only while its Condition passes wherever the Influence is used.

For example, **Lamplight** could use **Enough light** and shorten a task near a reading lamp. Several recipes can then share the same named adjustment instead of repeating its settings.

Choose an existing Condition. **Open** takes you to its requirements; **Browse Conditions** helps you create one if none is suitable. Changing a shared Condition also changes what this Influence requires.

## Choose how duration changes

New Influences start without a duration change. Click **+** on the right of **Duration**, then choose an operation. Opening the menu does not add anything until you choose.

The choice stays fixed while you edit its value. To use a different operation, remove the current change with the bin, then choose again with **+**. Removing it does not affect the saved Influence until you save; a complete Influence needs one duration change.

### Multiplier

A multiplier scales the whole duration. It must be greater than zero.

| Value | A task that normally takes 10 seconds |
| --- | --- |
| 0.5 | Takes 5 seconds — half the time. |
| 1 | Still takes 10 seconds. |
| 2 | Takes 20 seconds — twice the time. |

For example, **Pollution** with a multiplier of **2** makes affected work slower; **Blessing** with **0.8** reduces its duration by one fifth.

### Time adjustment

Add or subtract a fixed amount of time. The form uses seconds: **−2.5** shortens a task by two and a half seconds, while **+3** adds three seconds. A fixed change is useful when you want the same amount of time added or removed regardless of the original duration.

A factor of **0.5 ×** halves a 10-second task, while **−0.5 seconds** removes only half a second.

When several Influences apply, their multipliers are multiplied together first, then fixed time adjustments are added. For example, a 10-second task with **0.5 ×** and **+3 seconds** takes **8 seconds**. The final duration cannot fall below zero.

## Save and reuse

**Save** stores the name, Condition and duration change together. Editing a shared Influence changes its settings everywhere it is used.

These definitions are ready for reuse; existing recipes still keep their own duration settings for now. Saving an Influence alone does not change a running game. Until recipes can select Influences, every saved Influence appears under **Unused**.
`}</Markdown>
		),
	},
	delete: {
		title: "Deleting an Influence",
		content: (
			<Markdown>{`
Delete removes this Influence's name and duration settings. Its Condition and RuleSets stay in the project, so other definitions can keep using them.

For example, deleting **Pollution** leaves the **Smoke nearby** Condition available for another Influence.

There is no Undo after deletion. If you only want a different name, Condition or duration change, edit the Influence and save it instead.
`}</Markdown>
		),
	},
} satisfies Record<"general" | "delete", StudioPageHelp.Content>;

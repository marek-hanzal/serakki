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

Time changes apply to compatible durations. Counter changes apply separately to a Counter's minimum or maximum. Each assignment offers the changes its consumer supports.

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

## Counter bounds

Choose a **minimum** or **maximum** change when creating the Influence. A multiplier scales that one bound; an adjustment raises or lowers it. For example, a maximum of **10** with **× 1.5** and **+2** becomes **17**. Each bound combines its own multipliers first, then adjustments. A Counter without that base bound cannot use a change targeting it.

Assign these Influences from **Logic → Counters**. At the end of each simulation step, their Conditions read one common snapshot. The engine applies all calculated bounds together and clips current values where needed. Widening a limit does not refill a Counter.

Counter Rules may control these Influences too. If clipping changes a Rule's answer, the next step uses that answer. For example, a Condition checking **Energy > 5** can lower its maximum; the resulting lower Energy value changes the next evaluation. The game does one pass per step rather than repeatedly recalculating until nothing changes.

The saved state includes both the current value and the effective bounds used for it. UI reads that settled result, and loading does not perform an extra step. Invalid combinations, such as a minimum above the maximum, produce a diagnostic instead of silently exchanging the bounds.

## Save and reuse

The Item’s **Save** stores the Influence together with changes in every section. **Discard** restores the saved Item. Editing an Influence updates its assignments on this Item; other Items keep their own definitions.

To use an Influence, open an Item’s **Production** binding, add a slot with **+** in **Influences**, then choose the Influence in that slot's selector. For example, attach **Pollution** to several crop recipes, then let its Condition detect nearby smoke. Each recipe keeps its own base production time while sharing the slowdown.

Only the Influences assigned to that Production can change its duration. The game checks their Conditions when a job starts and keeps the resulting duration for that job, even if the smoke later clears. **Enable** and **Disable** still control whether work may run; an Influence changes the duration rather than granting permission.

Removing an Influence still assigned to a Production binding or Counter must be resolved before Save. Removing an assignment keeps the definition available in this Item.
`}</Markdown>
		),
	},
} satisfies Record<"general", StudioPageHelp.Content>;

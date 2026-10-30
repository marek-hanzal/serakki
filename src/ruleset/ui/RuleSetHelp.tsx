import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const RuleSetHelp = {
	rules: {
		title: "Building a RuleSet",
		content: (
			<Markdown>{`
## One group of requirements

A RuleSet answers one question: **does every Rule in this group pass?** Give the group a name you will recognize when choosing it in a Condition.

For example, **Ready to cook** might require a burning campfire nearby **and** at least two potatoes. Having the potatoes without the fire is not enough. This is what **AND** means.

## Add a Rule with +

Choose its kind when you add it. The kind stays fixed; to use a different kind, remove that Rule and add another. You can still change its settings, NOT and hints.

| Rule | What it checks |
| --- | --- |
| Constant | Always True or always False. Use these for ordinary Always and Never requirements. |
| Item exists | Whether the chosen Item can be found in the selected search area. |
| Exact item count | Whether there are exactly this many matching Items. **0** means none may be present. |
| Item count range | Whether the count falls between the chosen limits, including both ends. Leave one end empty for “at least” or “at most”. |
| In stack | Whether the Item being checked is sleeping in a stack, or belongs to an Inventory carried by a sleeping Item. The visible top does not count just because it has older forms underneath. |

Choose the Item and search area for an Item check. The search-area menu explains where each option looks.

## NOT asks for the opposite

An **Item exists** Rule for a campfire passes when the fire is found. Turn on **NOT** and it passes when no matching fire is found instead. NOT changes this one Rule, not the rest of the group.

## Write hints for the player

The two hints describe what the check found, **before NOT**:

- **Hint for true:** the fire was found — perhaps “The fire is too close.”
- **Hint for false:** it was not found — perhaps “Bring a burning campfire closer.”

Write the message that suits the story. “The answer waits among the trees” is just as valid as a direct instruction. Leave a hint empty when you want silence.

NOT keeps that explanation. If a nearby fire makes a negated Rule fail, its **true** hint still explains why. The same is true when a Condition negates the whole RuleSet.

## Order and reuse

Use the arrows to move Rules and Duplicate to copy one. When the group fails, its first failing Rule supplies the hint. When it passes, the first Rule supplies it. An empty selected hint stays empty, so put the most useful check first.

Keep at least one Rule, then **Save**. A shared RuleSet can be chosen by several Conditions; editing it changes all those references. Saving these definitions does not change the settings of existing recipes.
`}</Markdown>
		),
	},
	delete: {
		title: "Deleting a RuleSet",
		content: (
			<Markdown>{`
Delete removes this RuleSet and all the Rules inside it. Other RuleSets are left alone.

If a Condition still uses the RuleSet, deletion is blocked. Follow the listed Condition, remove or replace its reference, and save that change first. For example, replace **Nearby fire** with **Warm hearth** before deleting the old group.

The **Unused** filter in the RuleSets list finds groups with no current Condition references. It does not record whether a group was used in the past. Deletion has no Undo; keep the RuleSet if you may want it again.
`}</Markdown>
		),
	},
} satisfies Record<"rules" | "delete", StudioPageHelp.Content>;

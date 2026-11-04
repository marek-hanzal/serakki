import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const ConditionHelp = {
	alternatives: {
		title: "Building a Condition",
		content: (
			<Markdown>{`
## Offer alternative ways to pass

Conditions belong to this Item. Open a Condition where it is used, such as a Line’s **Enable**, then edit it in the next panel or choose **Create condition**. A Condition contains its own named rule groups. Add and edit each group's Rules directly here; the Item or Space has no separate RuleSets section.

A Condition passes when **at least one** of its RuleSets passes. This is what **OR** means. Name the Condition after the requirement it represents, such as **Enough light**.

For example, **Enough light** could offer **Lit reading lamp nearby** OR **Burning campfire nearby**. Either source is enough; the player does not need both.

Each RuleSet still requires all its own Rules. A more detailed Condition could accept:

- **Camp cooking:** a campfire AND two potatoes.
- **Kitchen cooking:** an oven AND two potatoes.

One complete alternative must pass. You cannot combine the fire from one alternative with the oven requirement from another. There are no extra operators or nested Conditions to configure.

A **Pattern** Rule is one requirement within its group. Every configured neighbor must match; ignored cells add no requirement. NOT on that Rule reverses the complete pattern, while NOT on the selected RuleSet reverses the entire group as usual.

The sentence below the name follows your edits, including every NOT and the Rules inside each named alternative. Long sentences stay on one line and end with an ellipsis.

## Choose and arrange rule groups

Open **View rule groups**, choose **Create rule group**, name it, then open **View rules** to add its checks. Use the arrows to arrange groups. Duplicate copies the complete group, including Rules, hints and its NOT setting. Keep at least one group before saving the Item or Space.

Each group belongs to this Condition. Editing it changes this Condition and every behavior that selects it. Other Conditions keep their own independent groups.

## Require the opposite of a group

Suppose **Warm and dry** requires warmth AND dry ground. **Must be met** requires both. **Must not be met** accepts a place that is **too cold or too wet**. This does not require both checks to fail. The generated sentence marks the reversed group as **NOT**.

**This group…** applies after all Rules combine: **NOT (warmth AND dry ground)** means **cold OR wet**. It does not require every Rule to fail. Each Rule’s own negation applies first; the same choice on one Rule reverses only that check.

## Hints come from the Rules

Write hints on the individual Rules, where you can explain exactly what was found or what is missing. A Condition uses the first passing alternative's explanation. If every alternative fails, it uses the first alternative's explanation. An ordinary failed group explains its first failing Rule. A negated alternative can fail because all its checks passed; it keeps the first Rule's explanation instead. Empty hints stay empty.

Put the most helpful alternative first. For example, offer the nearby reading lamp before a harder-to-find campfire if you want the first blocked hint to suggest the lamp.

NOT changes the answer but keeps the explanation of what actually happened. You do not need a second copy of every hint for a negated group.

The Item’s **Save** keeps this named Condition together with changes in every section; **Discard** restores the saved Item. A Line chooses **Enable** and **Disable** Conditions. Its Production bindings independently choose **Show** and **Hide** Conditions. Outcome sets and individual Outcomes choose **Enable** and **Disable** Conditions. Changing a Condition updates every use within this Item. Removing a Condition still in use must be resolved before Save. Influences also select Conditions; an assigned Influence changes a Production binding's duration when its Condition passes at job start.
`}</Markdown>
		),
	},
} satisfies Record<"alternatives", StudioPageHelp.Content>;

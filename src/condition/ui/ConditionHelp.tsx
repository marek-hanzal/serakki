import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const ConditionHelp = {
	alternatives: {
		title: "Building a Condition",
		content: (
			<Markdown>{`
## Offer alternative ways to pass

Saved Conditions open in read-only **Detail**. Choose **Edit** to change one, or **Delete** to inspect its references before removal. Save and Discard return from the editor to Detail.

A Condition passes when **at least one** of its RuleSets passes. This is what **OR** means. Name the Condition after the requirement it represents, such as **Enough light**.

For example, **Enough light** could offer **Lit reading lamp nearby** OR **Burning campfire nearby**. Either source is enough; the player does not need both.

Each RuleSet still requires all its own Rules. A more detailed Condition could accept:

- **Camp cooking:** a campfire AND two potatoes.
- **Kitchen cooking:** an oven AND two potatoes.

One complete alternative must pass. You cannot combine the fire from one alternative with the oven requirement from another. There are no extra operators or nested Conditions to configure.

The sentence below the name follows your edits, including every NOT and the Rules inside each named alternative. Long sentences stay on one line and end with an ellipsis.

## Choose and arrange RuleSets

Use **+** to add an alternative, choose its RuleSet, then use the arrows to put the alternatives in the order you want. Duplicate copies the selected alternative, including its NOT setting. Keep at least one alternative before saving.

A RuleSet is shared: editing its individual checks and hints also affects other Conditions which use it.

## Require the opposite of a group

Suppose **Warm and dry** requires warmth AND dry ground. **Must be met** requires both. **Must not be met** accepts a place that is **too cold or too wet**. This does not require both checks to fail. The generated sentence marks the reversed group as **NOT**.

This applies to the whole RuleSet. The same choice on an individual Rule reverses only that one check.

## Hints come from the Rules

Write hints on the individual Rules, where you can explain exactly what was found or what is missing. A Condition uses the first passing alternative's explanation. If every alternative fails, it uses the first alternative's explanation. An ordinary failed group explains its first failing Rule. A negated alternative can fail because all its checks passed; it keeps the first Rule's explanation instead. Empty hints stay empty.

Put the most helpful alternative first. For example, offer the nearby reading lamp before a harder-to-find campfire if you want the first blocked hint to suggest the lamp.

NOT changes the answer but keeps the explanation of what actually happened. You do not need a second copy of every hint for a negated group.

**Save** keeps this named Condition ready to reuse. A Line chooses **Enable** and **Disable** Conditions. Its Production bindings independently choose **Show** and **Hide** Conditions. Outcome sets and individual Outcomes choose **Enable** and **Disable** Conditions. Changing a shared Condition changes the requirement everywhere it is selected. Influences also select Conditions; an assigned Influence changes a Production binding's duration when its Condition passes at job start.
`}</Markdown>
		),
	},
	delete: {
		title: "Deleting a Condition",
		content: (
			<Markdown>{`
Delete removes this Condition and its list of alternatives. The referenced RuleSets and their Rules remain available.

If a Line, a Production binding, an Outcome table or an Influence uses the Condition, deletion is blocked. Follow each listed use, choose a different Condition, and save it first. Line and Production uses show their roles. Outcome uses link to the owning Line or Merge and show how many references its table contains. For example, point **Read by the hearth → Enable** to **Enough light** before removing **Reading lamp nearby**.

The **Unused** filter shows Conditions with no current references. It is not a history of past use. There is no Undo after deletion.
`}</Markdown>
		),
	},
} satisfies Record<"alternatives" | "delete", StudioPageHelp.Content>;

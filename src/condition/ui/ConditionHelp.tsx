import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const ConditionHelp = {
	alternatives: {
		title: "Building a Condition",
		content: (
			<Markdown>{`
## Offer alternative ways to pass

A Condition passes when **at least one** of its RuleSets passes. This is what **OR** means. Name the Condition after the requirement it represents, such as **Enough light**.

For example, **Enough light** could offer **Lit reading lamp nearby** OR **Burning campfire nearby**. Either source is enough; the player does not need both.

Each RuleSet still requires all its own Rules. A more detailed Condition could accept:

- **Camp cooking:** a campfire AND two potatoes.
- **Kitchen cooking:** an oven AND two potatoes.

One complete alternative must pass. You cannot combine the fire from one alternative with the oven requirement from another. There are no extra operators or nested Conditions to configure.

The **Meaning** summary follows your edits and spells out the complete requirement, including every NOT. Conditions also show the Rules inside each named alternative. Long summaries scroll inside the same space, keeping the controls below in place.

## Choose and arrange RuleSets

Use **+** to add an alternative, choose its RuleSet, then use the arrows to put the alternatives in the order you want. Duplicate copies the selected alternative, including its NOT setting. Keep at least one alternative before saving.

Open a referenced RuleSet to edit its individual checks and hints. It is shared: that edit also affects other Conditions which use it.

## NOT reverses the whole group

Suppose **Warm and dry** requires warmth AND dry ground. Without NOT, both are needed. With **NOT**, this alternative passes when the place is **too cold or too wet**. It does not require both checks to fail.

This differs from turning on NOT for an individual Rule inside the RuleSet. The sentence in the form shows which groups must pass and which must not.

## Hints come from the Rules

Write hints on the individual Rules, where you can explain exactly what was found or what is missing. A Condition uses the first passing alternative's explanation. If every alternative fails, it uses the first alternative's explanation. An ordinary failed group explains its first failing Rule. A negated alternative can fail because all its checks passed; it keeps the first Rule's explanation instead. Empty hints stay empty.

Put the most helpful alternative first. For example, offer the nearby reading lamp before a harder-to-find campfire if you want the first blocked hint to suggest the lamp.

NOT changes the answer but keeps the explanation of what actually happened. You do not need a second copy of every hint for a negated group.

**Save** keeps this named Condition ready to reuse. Existing recipes keep their current settings until they are connected to these definitions.
`}</Markdown>
		),
	},
	delete: {
		title: "Deleting a Condition",
		content: (
			<Markdown>{`
Delete removes this Condition and its list of alternatives. The referenced RuleSets and their Rules remain available.

If an Influence uses the Condition, deletion is blocked. Open the listed Influence, choose a different Condition, and save it first. For example, point **Lamplight** to **Enough light** before removing **Reading lamp nearby**.

The **Unused** filter shows Conditions with no current references. It is not a history of past use. There is no Undo after deletion.
`}</Markdown>
		),
	},
} satisfies Record<"alternatives" | "delete", StudioPageHelp.Content>;

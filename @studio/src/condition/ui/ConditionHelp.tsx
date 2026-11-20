import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/primitive/ui/Markdown";

export const ConditionHelp = {
	alternatives: {
		title: "Building a Condition",
		content: (
			<Markdown>{`
## Build a Condition

Open the field where the Rule applies, such as a Production's **Available**, and choose a Rule type in the Rules panel. One Rule is enough.

## Combine checks

Rules appear in order. Select the **AND** or **OR** between two members to change how their group combines. AND requires every member. OR requires at least one.

Use the right square to indent a row into a group. Indent the next adjacent row to join it. The left square takes a row back out one level. The editor offers two levels of indentation.

**NOT** before a Rule reverses that Rule. **NOT** on a group reverses its combined result. For example, **NOT (warm AND dry)** passes when it is cold, wet, or both.

## Counter checks

Choose Counter identities from the Project catalogue, including ones Self may receive later. **Has Counter — Self** checks presence and **NOT Has Counter** checks absence. A numeric Counter Rule requires that Counter to exist: if any numeric Counter read in a Condition is absent, the whole Condition fails before AND, OR or NOT. **NOT (Health > 0)** therefore also fails without Health.

## Explain a blocked check

Add a **Hint** to a Rule to explain why it blocks progress. A passing Condition shows no hint. The first applicable blocking hint follows the authored order.

Conditions belong to the Item. Editing an existing shared Condition updates each field that uses it. Save or discard the Condition together with the rest of the draft.
`}</Markdown>
		),
	},
} satisfies Record<"alternatives", StudioPageHelp.Content>;

import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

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

## Explain a blocked check

Add a **Hint** to a Rule to explain why it blocks progress. A passing Condition shows no hint. The first applicable blocking hint follows the authored order.

Conditions belong to the Item or Space. Editing an existing shared Condition updates each field that uses it. Save or discard the Condition together with the rest of the draft.
`}</Markdown>
		),
	},
} satisfies Record<"alternatives", StudioPageHelp.Content>;

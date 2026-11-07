import { Markdown } from "~/ui/ui/Markdown";

export const ReactionHelp = {
	title: "Reactions",
	content: (
		<Markdown>
			{
				"Choose a **Condition** and add the **Outcomes**. Use a sequence, chance rolls or weighted alternatives. The optional **Available** Condition can delay the action.\n\nWhile the trigger stays true, an unavailable or blocked action waits and retries once per simulation tick. For example, a pulled lever can open a door as soon as the doorway is free. Success or an accepted action with no effect completes the Reaction. The trigger must turn false before it can run again.\n\nOutcomes settle together. A blocked attempt leaves no partial effects. Saved games resume waiting activations and remember completed ones."
			}
		</Markdown>
	),
};

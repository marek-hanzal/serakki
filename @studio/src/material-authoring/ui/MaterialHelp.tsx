import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/primitive/ui/Markdown";

export const MaterialHelp = {
	title: "Materials",
	content: (
		<Markdown>
			{
				"**A Material describes an Item surface, its response to light and its own emission.** Assign one Material to each Item. Shared Materials update every Item that uses them.\n\nChoose **Edit** or press **E** on a saved Material to edit the current tab. All tabs share one draft. **Save** and **Discard** return to the read-only Material."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;

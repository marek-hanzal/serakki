import { Markdown } from "~/primitive/ui/Markdown";
import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";

export const StudioArtworkSectionHelp = {
	overview: {
		title: "Artwork",
		content: (
			<Markdown>
				{
					"Compare the original picture with the version included in the game. Check their dimensions and file sizes. Use **Optimize** to create a fresh game version from the original without replacing your original picture."
				}
			</Markdown>
		),
	},
	usage: {
		title: "Usage",
		content: (
			<Markdown>
				{
					"See where this Artwork is used in your saved project. Open a listed use to view or change it."
				}
			</Markdown>
		),
	},
	notes: {
		title: "Notes",
		content: (
			<Markdown>
				{
					"Write reminders and design ideas. You can use **Markdown** for headings, lists and links.\n\nA Note can be attached to several Items, images or audio files. It is the same Note in each place, so edits appear wherever it is attached.\n\nRemoving an attachment keeps the Note. Deleting the Note removes it everywhere. Notes stay in Studio; players do not see them in the built game."
				}
			</Markdown>
		),
	},
	delete: {
		title: "Delete artwork",
		content: (
			<Markdown>
				{"Remove or replace the uses listed in Usage before deleting this Artwork."}
			</Markdown>
		),
	},
	edit: {
		title: "Edit artwork",
		content: (
			<Markdown>
				{"Rename the Artwork, replace its square image, or do both in one save."}
			</Markdown>
		),
	},
} satisfies Record<string, StudioPageHelp.Content>;

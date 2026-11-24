import { Markdown } from "~/primitive/ui/Markdown";
import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";

export const StudioArtworkSectionHelp = {
	overview: {
		title: "Artwork",
		content: (
			<Markdown>
				{
					"Shows your original picture with its file size and the size of its game image, the version included in the built game. **Optimize** prepares a fresh game image from the original without replacing your original picture."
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

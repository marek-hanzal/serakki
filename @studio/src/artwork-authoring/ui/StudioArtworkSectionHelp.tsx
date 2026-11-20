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

import { Markdown } from "~/ui/ui/Markdown";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

export const StudioArtworkSectionHelp = {
	overview: {
		title: "Artwork",
		content: (
			<Markdown>
				{
					"Compare the original Artwork with the image used in the built game. Inspect their dimensions and file sizes, and use Optimize to regenerate the game image from the original."
				}
			</Markdown>
		),
	},
	usage: {
		title: "Usage",
		content: <Markdown>{"Shows every saved Item that references this Artwork."}</Markdown>,
	},
	notes: {
		title: "Notes",
		content: (
			<Markdown>
				{
					"Keep ideas, reminders and decisions in **Markdown**.\n\nA note may link to several Items or Resources. Their Notes tabs show the same shared note, already filtered for that entry.\n\nRemoving a link keeps the note. Deleting a note removes it everywhere. Notes travel with the Studio project but are left out of built game folders.\n"
				}
			</Markdown>
		),
	},
	delete: {
		title: "Delete artwork",
		content: (
			<Markdown>
				{"Artwork can be deleted only after every saved reference is removed."}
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

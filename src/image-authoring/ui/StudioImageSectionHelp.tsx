import { Markdown } from "~/ui/ui/Markdown";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

export const StudioImageSectionHelp = {
	overview: {
		title: "Images",
		content: (
			<Markdown>
				{
					"Compare the original Image with the image used in the built game. Inspect their dimensions and file sizes, and use Optimize to regenerate the game image from the original."
				}
			</Markdown>
		),
	},
	usage: {
		title: "Usage",
		content: (
			<Markdown>
				{"Shows every saved Hero or About avatar assignment that uses this Image."}
			</Markdown>
		),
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
		title: "Delete image",
		content: (
			<Markdown>
				{"Images can be deleted only after every saved Project assignment is removed."}
			</Markdown>
		),
	},
	edit: {
		title: "Edit image",
		content: (
			<Markdown>{"Rename the Image, replace its image, or do both in one save."}</Markdown>
		),
	},
} satisfies Record<string, StudioPageHelp.Content>;

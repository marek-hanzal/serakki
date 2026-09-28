import type { EditorPageHelpContent } from "~/authoring-shell/ui/EditorPageHelp";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";

export const EditorImageSectionHelp = {
	overview: {
		title: <Tx label="Images" />,
		content: <Mx label="Image overview help" />,
	},
	usage: {
		title: <Tx label="Usage" />,
		content: <Mx label="Image usage help" />,
	},
	notes: {
		title: <Tx label="Notes" />,
		content: <Mx label="Notes help" />,
	},
	delete: {
		title: <Tx label="Delete image" />,
		content: <Mx label="Image delete help" />,
	},
	edit: {
		title: <Tx label="Edit image" />,
		content: <Mx label="Image editing help" />,
	},
} satisfies Record<string, EditorPageHelpContent>;

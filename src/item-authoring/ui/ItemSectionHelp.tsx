import type { SectionId } from "~/item-authoring/type/Section";
import type { EditorPageHelpContent } from "~/authoring-shell/ui/EditorPageHelp";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";

/** Shares each item's page-level explanation between detail and authoring. */
export const ItemSectionHelp: Record<SectionId, EditorPageHelpContent> = {
	identity: {
		title: <Tx label="Item" />,
		content: (
			<>
				<Mx label="Item identity help" />
				<Mx label="Item detail music help" />
			</>
		),
	},
	production: {
		title: <Tx label="Production" />,
		content: <Mx label="Item production help" />,
	},
	notes: {
		title: <Tx label="Notes" />,
		content: <Mx label="Notes help" />,
	},
	delete: {
		title: <Tx label="Delete item" />,
		content: <Mx label="Item delete help" />,
	},
	merges: {
		title: <Tx label="Merges" />,
		content: <Mx label="Item merges help" />,
	},
	lifetime: {
		title: <Tx label="Lifetime" />,
		content: <Mx label="Item lifetime help" />,
	},
	units: {
		title: <Tx label="Units" />,
		content: <Mx label="Item units help" />,
	},
	interval: {
		title: <Tx label="Interval" />,
		content: <Mx label="Item interval help" />,
	},
	artwork: {
		title: <Tx label="Artwork" />,
		content: <Mx label="Item artwork help" />,
	},
	chain: {
		title: <Tx label="Chain" />,
		content: <Mx label="Chain help" />,
	},
	connections: {
		title: <Tx label="Connections" />,
		content: <Mx label="Item connections help" />,
	},
};

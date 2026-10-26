import { Markdown } from "~/ui/ui/Markdown";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

/** Shares each item's page-level explanation between detail and authoring. */
export const ItemSectionHelp: Record<SectionId, StudioPageHelp.Content> = {
	identity: {
		title: "Item",
		content: (
			<>
				<Markdown>
					{
						"The Item page contains the item's name, description, interface, Units and other basic settings.\n\n- Each cell holds one item.\n- **Show all** opens the full detail page for a section; **Edit** opens its form.\n\nMerges work independently of Production, Lifetime and Interval. The item UID never changes.\n"
					}
				</Markdown>
				<Markdown>
					{
						"Choose music to set the mood while the player explores this item's detail. Use **Play** to listen before choosing.\n\nThe music fades in gently and keeps playing while the detail is open. Each repeat starts somewhere different in the track, so it doesn't always sound the same.\n\nWhen the player closes the detail, the previous music picks up where it left off. Opening another item switches to that item's music, or returns to the regular playlist if none is set.\n\nLeave **Music** empty to keep the regular playlist playing.\n"
					}
				</Markdown>
			</>
		),
	},
	production: {
		title: "Production",
		content: (
			<Markdown>
				{
					"Production contains the jobs a player can start on this item.\n\n- **Default** is the initial line for manual production.\n- Lifetime, Interval and Unit lines live in their own tabs and share this item's queue.\n- The active job counts toward queue capacity.\n- Item interface **Default** shows all visible manual lines; **Simple** shows controls for the Default line.\n"
				}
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
		title: "Delete item",
		content: (
			<Markdown>
				{
					"Delete first shows every saved place that still uses this item.\n\nRemove those links normally, or use **Force delete** to remove the listed starting items, requirements and outputs too. The confirmation shows the exact damage before anything happens.\n\nArtwork files and Notes stay; only this item's note links are removed.\n"
				}
			</Markdown>
		),
	},
	merges: {
		title: "Merges",
		content: (
			<Markdown>
				{
					"A merge starts when you drop this item onto the selected **Merge with** item.\n\n- **Dragged item** decides what happens to the item you moved.\n- **Target item** decides what happens to the item receiving it.\n- **Merge output** may create extra items afterward.\n\nDirection matters: A onto B is not B onto A. Changes start working after **Save**.\n"
				}
			</Markdown>
		),
	},
	lifetime: {
		title: "Lifetime",
		content: (
			<Markdown>
				Set when this item ends, with its own status, rules and expiry lines.
			</Markdown>
		),
	},
	units: {
		title: "Units",
		content: (
			<Markdown>
				{
					"Units are a spendable amount inside each item: health, fuel, charges, whatever fits your game.\n\n**Units** sets the amount for every new item. Spending the last Unit ends the item and can start one weighted line from this tab.\n"
				}
			</Markdown>
		),
	},
	interval: {
		title: "Interval",
		content: (
			<Markdown>
				Set a recurring timer. Each production line controls its own availability on every
				pulse.
			</Markdown>
		),
	},
	artwork: {
		title: "Artwork",
		content: (
			<Markdown>
				{
					"Artwork combines a base image with an optional overlay.\n\n**Base tile scale** sizes both images together. `1` uses the whole image canvas; transparent PNG padding still counts. Scale changes appearance only, never occupied cells.\n\nAdd an optional **Artwork effect** for a tinted light or shadow. It uses its own Artwork, color, size, intensity, and blend mode.\n\nBoth the complete Item render and the isolated effect update immediately and match Item detail.\n"
				}
			</Markdown>
		),
	},
	chain: {
		title: "Chain",
		content: (
			<Markdown>
				{
					"Chain follows authored consequences through production, merges, Lifetime expiry, unit depletion, spaces and templates.\n\n- **Direction matters.** Every arrow keeps the original relationship and its exact source.\n- **Paths** show the sequence of nodes. The rows below explain each relationship, including alternative sets, chances, quantities and conditions.\n- Depth counts relationships. The default is **five steps**; you can select one to twelve.\n- A visible limit means additional relationships may remain outside the result.\n\nConditions and alternatives remain authored facts. This view does not calculate a production plan or evaluate the current game state.\n"
				}
			</Markdown>
		),
	},
	connections: {
		title: "Connections",
		content: (
			<Markdown>
				{
					"Connections searches the project's authored graph. Choose a relationship type and optionally a counterpart.\n\n- **All relationships** includes incoming and outgoing links, including rules, merges, spaces and templates.\n- **Merges into** shows the targets of this item's merges. **Accepts merge from** finds items with a merge targeting this item.\n- **Inputs** and **Required by** follow line materials, selectors and unit costs.\n- **Produces** and **Produced by** follow authored outputs and replacements.\n- **Rule references** and **Referenced by rules** keep condition mentions separate from consumed inputs.\n\nEvery arrow keeps its authored direction. Repeated links remain separate occurrences. **Details** preserves exact source paths, alternative groups, chance and guards; the operation link opens its owner for editing.\n"
				}
			</Markdown>
		),
	},
};

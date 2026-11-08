import { DropHelp } from "~/production-authoring/ui/DropHelp";
import { OrderHelp } from "~/production-authoring/ui/OrderHelp";
import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { ReactionHelp } from "~/reaction/ui/ReactionHelp";
import { Markdown } from "~/ui/ui/Markdown";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

const InteractionHelp = () => (
	<Markdown>
		{
			"Open **Apply** to select a target, or **Receive** to select an incoming Item. Each page edits its own ordered rules. Selectors offer **Item**, **Group** and **Any**.\n\nThe first matching Apply takes priority over Receive. A failed Condition or blocked result rejects that selected interaction.\n\nEach participant directly owns **Outcomes**, **Rolls** or **Weighted sets**. Its optional **Available** Condition is checked with that participant as Self before either branch applies. The header's Available uses the rule's author as Self.\n\nFor a tool charge, require **Uses ≥ 1** on the tool's branch and add **Counter → Uses → −1**. A guaranteed Counter change outside a probabilistic group also applies on a missed roll.\n\nApply runs Dragged then Target. Receive runs Target then Dragged. Both plans resolve against the same starting facts and commit atomically with their nested effects. A later block rolls back the entire attempt.\n\n**Save** admits the complete Item draft. **Discard** restores its saved configuration."
		}
	</Markdown>
);

/** Shares each item's page-level explanation between detail and authoring. */
export const ItemSectionHelp: Record<SectionId, StudioPageHelp.Content> = {
	identity: {
		title: "Item",
		content: (
			<>
				<Markdown>
					{
						"Set the Item's name, description and how its controls appear to the player. Use the menus above to add recipes, timers, artwork and Apply / Receive rules. Each section keeps its existing letter shortcut.\n\nEach Board cell holds one Item. **Show all** opens a section's full details; **Edit** opens its settings.\n\nApply and Receive work independently of Production and Intervals."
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
	groups: {
		title: "Group",
		content: (
			<Markdown>
				{
					"An Item can belong to several named groups. Search existing groups or explicitly create one, then remove memberships individually. Names are trimmed, case-sensitive and shared within this project.\n\nChoose a group to inspect its other members and open their Item forms. Add or remove members here to stage membership changes alongside this Item draft. Save commits all changed memberships together; Discard removes the pending edits.\n\nA group selector matches any member definition. It does not combine runtime Items, choose output definitions or alter distance or consumption rules. Counter targets still choose a specific Item."
				}
			</Markdown>
		),
	},
	conditions: ConditionHelp.alternatives,
	diagnostics: {
		title: "Diagnostics",
		content: (
			<Markdown>
				{
					"Read non-blocking authoring advisories from the accepted project configuration. Each finding explains the behavior, its evidence and limits, and a suggested change. Source links open the relevant Item section or local definition. Fixes use ordinary Edit and Save.\n\nThe report refreshes after accepted edits. Unsaved drafts and live Board state are not analyzed. Export text shares the same findings and revision, including coverage limits. No supported pitfalls found is not a guarantee of safe or complete gameplay."
				}
			</Markdown>
		),
	},
	reactions: {
		title: ReactionHelp.title,
		content: (
			<>
				{ReactionHelp.content}
				<DropHelp />
				<OrderHelp />
			</>
		),
	},
	production: {
		title: "Production",
		content: (
			<>
				<Markdown>
					{
						"**Production** gives the Item timed work that starts only when it is idle and the complete recipe is ready. Choose **Create Production action**, then **Outcomes** to start with a direct sequence and zero duration or **Line** to set up a recipe. Both use the same immediate start and Line settings.\n\nFor example, create **Cook fish** with its ingredients, result and a fixed 20-second duration.\n\n- **Action** interface or activation requires exactly one Production recipe. **Production** interface lets the player choose an exact recipe.\n- **Available** must pass only when work starts. **Run while** must pass at start and throughout work; a false Condition pauses the Job, and a true Condition resumes it. **Visible** independently controls display and never pauses work. Leaving a Condition empty permits it.\n- The **Detailed** recipe interface shows ingredients. **Simple** keeps the controls and hides the ingredients. The requirements still apply.\n- **Duration** is fixed and captured when a job starts. Every Job completes on an eligible simulation step, including 00:00. Conditions do not change its speed.\n\nDuplicating a Production Line gives the copy a fresh UID. Action Items must keep exactly one recipe; switch to Production before saving multiple recipes. Save keeps your changes. Discard restores the saved configuration."
					}
				</Markdown>
				<DropHelp />
				<OrderHelp />
			</>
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
		title: "Delete item",
		content: (
			<Markdown>
				{
					"Check where this Item is used before deleting it. You can remove those uses yourself, or choose **Force delete** to remove the listed starting Items, recipe requirements and results as well. Review the confirmation before continuing.\n\nArtwork files and Notes stay in the project. Notes are simply unlinked from this Item."
				}
			</Markdown>
		),
	},
	apply: {
		title: "Apply",
		content: (
			<>
				<InteractionHelp />
				<DropHelp />
				<OrderHelp />
			</>
		),
	},
	receive: {
		title: "Receive",
		content: (
			<>
				<InteractionHelp />
				<DropHelp />
				<OrderHelp />
			</>
		),
	},
	interval: {
		title: "Interval",
		content: (
			<>
				<Markdown>
					{
						"Intervals each attempt an action at their own period, in authored order. Replace the Item to enter a new phase with different intervals. Open **Outcomes** to choose a direct sequence, ordered Rolls or Weighted sets. Outcomes make each change explicitly; an empty sequence is a valid idle alternative.\n\nFor example, set a Tree to drop fruit every 30 seconds. A blocked attempt spends nothing and the next pulse tries again. Time away from the Board does not build up missed attempts.\n\nRemoving an Interval removes its period and action from the definition."
					}
				</Markdown>
				<DropHelp />
				<OrderHelp />
			</>
		),
	},
	lighting: {
		title: "Lighting",
		content: (
			<Markdown>
				{
					"**Lighting controls how this Item lights its surroundings.** Enable **Emit light**, choose a color, strength and circular radius. The light fades smoothly to zero at the edge of its radius. Several lights add together.\n\nA light does not need a visible glow: a chest or crystal can light the room using these settings alone. Configure **Emissive** and **Bloom** on the selected Material to make its surface glow. They do not illuminate the Board or other Items.\n\n**Cast shadows** controls whether this Item draws a shadow when other lights are present. Nearby shadows interaction into one soft shape, so overlaps do not become darker. Turning it off does not stop the Item from receiving or emitting light.\n\n**Contact shadow** adds a soft patch just beneath the picture, helping the Item feel grounded. Choose its color here; white removes the darkening. Its shape follows the Item and fades into darkness with the ground. It also works with Cast shadows off.\n\n**Shadow offsets** align the shadows with the picture. The shadows keep the shape of the picture and move away from nearby lights. At 0 they follow the picture; X = 25 shifts them a quarter of a tile right, and Y = −25 shifts them up. The Item image stays where it is, and changing its size does not change this offset."
				}
			</Markdown>
		),
	},
	artwork: {
		title: "Artwork",
		content: (
			<Markdown>
				{
					"Choose the Item’s base **Material** under **Artwork**. A new Item starts with an empty Material unless you create it from Artwork. The base look is also used in catalogue and reference previews.\n\n**Variants** give the same Item a different look when a Condition is met. Open **View variants** and choose **Create variant**, then set its **Condition** and **Material**. For example, a Charged Condition can make a crystal glow. Open the Variant’s **Condition** to choose, create or edit it.\n\nVariants are checked from top to bottom for each live Item. The first match supplies its Material; when none match, the Item uses its base Material. Use **Move up / Move down** to change the order. This changes the look without replacing the Item or interrupting its work. Production keeps its own Conditions.\n\n**Scale** sizes the Artwork inside one Board tile and applies to the base Material and every Variant. 1 uses the full image canvas; 0.5 uses half. Transparent space around an image counts toward its size. Scaling changes how the Item looks, not how many cells it occupies.\n\nA visual Material uses an Artwork image for its base color and can add surface maps, **Emissive**, **Bloom** and **Glow**. An emissive map can make selected parts, such as eyes, remain visible in complete darkness without lighting their surroundings."
				}
			</Markdown>
		),
	},
	chain: {
		title: "Chain",
		content: (
			<Markdown>
				{
					"Follow what can come from this Item: recipe results, interaction replacements and Spaces.\n\n- **Direct effects** starts with this Item. Later steps group the relationships by their source. Each source and recipe appears once, with its results beside it.\n- Amounts, alternative output sets, roll chances and conditions stay separate. A 100% roll still needs its recipe and conditions to apply.\n- One step is one authored relationship, not a gameplay action or a duration. Choose how far to look, from one to twelve steps.\n- Open an Item to inspect it, or an outcome's source link to edit that exact occurrence.\n- A limit notice means the displayed subgraph is incomplete.\n\nThis view describes authored possibilities without evaluating gameplay. Use **Paths** for routes to the discovered destinations and **Connections** for direct relationships and requirements."
				}
			</Markdown>
		),
	},
	paths: {
		title: "Paths",
		content: (
			<Markdown>
				{
					"Shows one shortest discovered route from this Item to each reached destination, within the selected depth and search limits.\n\nEach numbered step retains its direction and exact authored source. These are structural relationships, not a guaranteed sequence of gameplay actions.\n\nThis is not an enumeration of every possible route. Parallel occurrences and cycle-closing relationships remain visible in **Chain**. Conditions, ingredients, amounts and chances are explained there. A limit notice means more destinations or relationships may exist."
				}
			</Markdown>
		),
	},
	connections: {
		title: "Connections",
		content: (
			<Markdown>
				{
					"Find where this Item is used and what it can produce. Choose the kind of connection you want to see, then optionally narrow it to another Item.\n\n- **All relationships** shows uses in recipes, rules, Apply / Receive and Spaces.\n- **Applies to** shows what this Item can be dropped onto. **Receives from** shows what can be dropped onto it.\n- **Inputs** and **Required by** show recipe materials.\n- **Produces** and **Produced by** show recipe results and replacements.\n- **Rule references** and **Referenced by rules** show conditions that mention an Item without necessarily using it up.\n\nFollow an arrow to understand its direction. Open **Details** to see the amounts, chances and conditions. Use the recipe or section link to edit the place that creates the connection."
				}
			</Markdown>
		),
	},
};

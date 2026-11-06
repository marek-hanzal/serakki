import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { ReactionHelp } from "~/reaction/ui/ReactionHelp";
import { Markdown } from "~/ui/ui/Markdown";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

const InteractionHelp = () => (
	<Markdown>
		{
			"Open **Apply** to select a target, or **Receive** to select an incoming Item. Each page edits only its own rules. Both selectors offer **Item**, **Group** or **Any**.\n\nThe first matching Apply wins before the first matching Receive, in authored order. **Apply Any shadows every Receive**. A selected rule owns the attempt: unavailable Lines, failed Conditions, inputs or capacity never try another rule or Swap.\n\nUse optional **Available** to gate the whole selected interaction against the owning Item. Open **View dragged lines** or **View target lines** and choose **Create Line**. Each candidate owns its complete recipe, optional Available Condition and Weight. Removing the last Line turns off that participant’s branch.\n\nThe **Target Item** is the receiver in both directions. The dragged Item owns the Apply rule and the target Item owns the Receive rule. Both branches use Conditions from the rule’s author, with their own participant as **Self**. Each candidate checks its Available Condition at that participant's original cell. Ordinary Drop Self uses the captured target cell. The rule owner claims inputs and applies Outcomes first: **Apply → Dragged Item**, **Receive → Target Item**. Both configured participants must succeed together; a blocked result never rerolls. Ordinary Outcomes determine every change.\n\n**Disable** removes the current direction’s rules and their recipes. Changes start working after **Save**; **Discard** restores the saved configuration."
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
						"Set the Item's name, description and how its controls appear to the player. Use the menus above to add recipes, timers, artwork and Apply / Receive rules. Each section keeps its existing letter shortcut.\n\nEach Board cell holds one Item. **Show all** opens a section's full details; **Edit** opens its settings.\n\nApply and Receive can still work when Production, Lifetime or Interval is turned off."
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
	reactions: ReactionHelp,
	production: {
		title: "Production",
		content: (
			<Markdown>
				{
					"**Production** gives the Item a shared work queue. Enable it, then use **+** to create a **Production Line**. Each Line defines timed work with its own name, inputs, outcomes, availability, Artwork, interface and visibility.\n\nFor example, create **Cook fish** with its ingredients, result and a 20-second duration.\n\n- **Queue capacity** limits accepted work, including the active job.\n- **Default** sets the authored starting choice for **Simple Production** and the **Default Production** trigger. A player can override that choice for a live Item.\n- **Available** must pass for admission and continued work. **Visible** independently controls display and never pauses work. Leaving either Condition empty permits it.\n- The **Default** interface shows ingredients. **Simple** keeps the controls and hides the ingredients. The requirements still apply.\n- **Influences** change the Line's duration when their Conditions pass. Multipliers combine first, followed by fixed time changes. The resulting duration is captured when a job starts.\n\nDuplicating a Production Line gives the copy a fresh UID and keeps the authored Default on its original Line. Removing the selected Line clears the authored Default. Save keeps your changes. Discard restores the saved configuration."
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
		content: <InteractionHelp />,
	},
	receive: {
		title: "Receive",
		content: <InteractionHelp />,
	},
	lifetime: {
		title: "Lifetime",
		content: (
			<Markdown>
				{
					"Lifetime gives each Item a countdown, such as a Campfire that burns for five minutes. Set its duration and use **View lines → Create Line** to add a recipe for the moment it ends.\n\nThe countdown continues in storage. When it reaches zero, the Item attempts one available Line from this list once. Each assignment's optional Available Condition determines eligibility; its Weight determines the relative chance when several are available. Materials and Counter costs must be ready when this event occurs. Inputs and Outcomes commit together; a blocked attempt spends nothing.\n\nFor example, a Campfire's Line could create Ash and use **Remove** to remove that exact Campfire. Lifetime alone leaves the Campfire in place; its Interval and Production can continue. An unavailable or blocked reaction is not retried. The timer owns the countdown and its weighted recipes.\n\nDisabling Lifetime removes the timer and its recipes."
				}
			</Markdown>
		),
	},
	interval: {
		title: "Interval",
		content: (
			<Markdown>
				{
					"Interval lets an Item attempt an action repeatedly. Set the duration between attempts, then use **View lines → Create Line** to add a recipe.\n\nFor example, a Tree can attempt **Grow fruit** every 30 seconds. At each attempt, one available Line is chosen. Each assignment's optional Available Condition determines eligibility; its Weight sets the relative chance when several Lines are available.\n\nMaterials and Counter costs must be ready when this event occurs. Inputs and Outcomes commit together; a blocked attempt spends nothing. Each attempt applies the Line’s outcomes without creating a job. An unavailable or blocked attempt is skipped; a later pulse is a new attempt. Time away from the Board does not build up missed attempts.\n\nDisabling Interval removes the timer and its recipes."
				}
			</Markdown>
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

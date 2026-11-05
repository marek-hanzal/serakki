import { DropHelp } from "~/production-authoring/ui/DropHelp";
import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { CounterHelp } from "~/counter/ui/CounterHelp";
import { ReactionHelp } from "~/reaction/ui/ReactionHelp";
import { OrderHelp } from "~/production-authoring/ui/OrderHelp";
import { Markdown } from "~/ui/ui/Markdown";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

const InteractionHelp = () => (
	<Markdown>
		{
			"Open **Apply** to select a target, or **Receive** to select an incoming Item. Each page edits only its own rules. Both selectors offer **Item**, **Group** or **Any**.\n\nThe first matching Apply wins before the first matching Receive, in authored order. **Apply Any shadows every Receive**. A selected rule owns the attempt: unavailable Lines, failed Conditions, inputs or capacity never try another rule or Swap.\n\nUse optional **Available** to gate the whole selected interaction against the owning Item. Under **Lines**, choose **Dragged Item** or **Target Item** and use **+** to add a local Line reference. Each reference owns its optional Available Condition and Weight. Its trash removes that reference, keeping the Line definition. Removing the last reference turns off that participant’s branch; it runs no Line and makes no change. The other participant’s Lines stay unchanged.\n\nBoth participants use this author’s local Lines, RuleSets and Conditions. **Self** is the exact participant, not the definition author. Each candidate checks its Available Condition around its participant's original cell; ordinary Drop Self uses the captured target cell. The rule owner claims inputs and applies Outcomes first: **Apply → Dragged Item**, **Receive → Target Item**. Both configured participants must succeed together; a blocked result never rerolls. Ordinary Outcomes determine every change.\n\n**Disable** removes only the current page’s rules. The other direction and local Line definitions stay unchanged. Changes start working after **Save**; **Discard** restores the saved configuration."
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
	counters: CounterHelp,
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
	lines: {
		title: "Lines",
		content: (
			<>
				<Markdown>
					{
						"Lines are reusable definitions owned by this Item. Each one defines a name, ingredients and optional outcomes. A definition does not start by itself.\n\nFor example, **Cook fish** can consume Raw fish and create Cooked fish. Put an optional **Available** Condition on each use of that Line. Without one, that use needs only its inputs to be ready.\n\nSelect the definition in **Apply**, **Receive**, **Reactions**, **Interval** or **Lifetime**. Production owns its own embedded recipe instead of referencing these standalone Lines. Timers own their countdown and reference standalone definitions directly.\n\nSet optional **Available** and **Weight** on each assignment in Interval or Lifetime. It controls that list's relative chance and does not belong to the shared Line definition or a player's direct Production choice.\n\nInputs can consume materials, reserve them for the action, or charge a Counter cost. Counter costs are checked when queued and paid once when work starts; cancelling work does not refund them. A query chooses one Item that can pay the full cost above its current minimum. Timers pay ready inputs immediately with Outcomes, without a Job or delivery. Consume spends Board materials; Reserve leaves them in place. A blocked attempt spends nothing. Outcomes can create Items or perform other actions. **Remove** removes the exact Item running the outcome, wherever it is at that moment. It has no target selector. Lifetime reaching zero does not remove an Item by itself. Each weighted outcome set and individual result may have its own optional Available Condition: sets qualify before weighted selection, while individual results qualify after their roll succeeds. A failed result Condition skips that result without a replacement roll. If an admitted Outcome cannot settle, the whole attempt rolls back.\n\nDuplicate creates a new definition with a fresh identity. Removing a definition still referenced by this Item must be resolved before Save. Disabling a capability never deletes its definitions."
					}
				</Markdown>
				<DropHelp />
				<OrderHelp />
			</>
		),
	},
	production: {
		title: "Production",
		content: (
			<Markdown>
				{
					"Production owns recipes as jobs the player can start. Enable Production and use **+** to create one, then edit its name, inputs and outcomes directly here. Each Production has its own availability, duration, artwork, interface and visibility. Standalone Lines remain for other consumers.\n\nFor example, create **Cook fish** with its ingredients, result and a 20-second duration.\n\n- **Queue capacity** limits accepted work, including the active job.\n- **Default** selects the main binding used by the Item's Simple or Direct interface. Only one binding can be Default.\n- **Available** must pass for admission and continued work. **Visible** independently controls display and never pauses work. Leaving either Condition empty permits it.\n- **Default** interface shows ingredients; **Simple** keeps the controls and hides the ingredients. The requirements still apply.\n- **Influences** change this binding's duration when their Conditions pass. Multipliers combine first, followed by fixed time changes. The resulting duration is captured when a job starts.\n\nDuplicate copies a Production and its recipe under fresh identities. Removing a Production removes its owned recipe. Save keeps your changes; Discard restores the saved configuration."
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
					"Lifetime gives each Item a countdown, such as a Campfire that burns for five minutes. Set its duration and use **+** to choose local Lines for the moment it ends. Create those definitions in **Lines** first.\n\nThe countdown continues in storage. When it reaches zero, the Item attempts one available Line from this list once. Each assignment's optional Available Condition determines eligibility; its Weight determines the relative chance when several are available. Materials and Counter costs must be ready when this event occurs. Inputs and Outcomes commit together; a blocked attempt spends nothing.\n\nFor example, a Campfire's Line could create Ash and use **Remove** to remove that exact Campfire. Lifetime alone leaves the Campfire in place; its Interval and Production can continue. An unavailable or blocked reaction is not retried. The timer owns the countdown; its reference adds no separate production duration, Default or interface.\n\nDisabling Lifetime removes the timer and its references, keeping the local Line definitions."
				}
			</Markdown>
		),
	},
	interval: {
		title: "Interval",
		content: (
			<Markdown>
				{
					"Interval lets an Item attempt an action repeatedly. Set the duration between attempts, then use **+** to choose local Lines. Create the definitions in **Lines** first.\n\nFor example, a Tree can attempt **Grow fruit** every 30 seconds. At each attempt, one available Line is chosen. Each assignment's optional Available Condition determines eligibility; its Weight sets the relative chance when several Lines are available.\n\nMaterials and Counter costs must be ready when this event occurs. Inputs and Outcomes commit together; a blocked attempt spends nothing. Each attempt applies the Line’s outcomes without creating a job. An unavailable or blocked attempt is skipped; a later pulse is a new attempt. The timer reference has no separate production duration, Default or interface. Time away from the Board does not build up missed attempts.\n\nDisabling Interval removes the timer and its references, keeping the local Line definitions."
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
					"**Appearance** sets the Item's usual look. Choose its **Material** here. This is also the look used in catalogue and reference previews.\n\n**Variants** give the same Item a different look when a Condition is met. Use **+** to add a Variant, then choose its **Condition** and **Material**. For example, a Charged Condition can make a crystal glow. Open the Variant’s **Condition** to choose, create or edit it.\n\nVariants are checked from top to bottom for each live Item. The first match supplies its Material; when none match, the Item uses its Appearance. Use **Move up / Move down** to change the order. This changes the look without replacing the Item or interrupting its work. Production keeps its own Conditions.\n\n**Scale** sizes the Artwork inside one Board tile and applies to Appearance and every Variant. 1 uses the full image canvas; 0.5 uses half. Transparent space around an image counts toward its size. Scaling changes how the Item looks, not how many cells it occupies.\n\nThe Material owns its Artwork, surface maps, **Emissive**, **Bloom** and **Glow**. An emissive map can make selected parts, such as eyes, remain visible in complete darkness without lighting their surroundings."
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

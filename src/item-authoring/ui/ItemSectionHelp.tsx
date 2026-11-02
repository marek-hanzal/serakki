import { DropHelp } from "~/production-authoring/ui/DropHelp";
import { RuleSetHelp } from "~/ruleset/ui/RuleSetHelp";
import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { InfluenceHelp } from "~/influence/ui/InfluenceHelp";
import { CounterHelp } from "~/counter/ui/CounterHelp";
import { ReactionHelp } from "~/reaction/ui/ReactionHelp";
import { OrderHelp } from "~/production-authoring/ui/OrderHelp";
import { Markdown } from "~/ui/ui/Markdown";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";

const InteractionHelp = () => (
	<Markdown>
		{
			"Open **Apply** to select a target, or **Receive** to select an incoming Item. Each page edits only its own rules. Both selectors offer **Item**, **Group** or **Any**.\n\nThe first matching Apply wins before the first matching Receive, in authored order. **Apply Any shadows every Receive**. A selected rule owns the attempt: unavailable Lines, failed Conditions, inputs or capacity never try another rule or Swap.\n\nUnder **Lines**, choose **Dragged Item** or **Target Item** and use **+** to add a local Line reference. Its trash removes that reference, keeping the Line definition. Removing the last reference retains an **empty pool**, which rejects the interaction. The trash beside the participant selector removes that participant’s entire configuration; an unconfigured participant makes no change.\n\nBoth participants use this author’s local Lines, RuleSets and Conditions. **Self** is the exact participant, not the definition author. Each participant checks Conditions around its original cell; ordinary Drop Self uses the captured target cell. **Run first** controls input claims and Outcome order. Both configured participants must succeed together; a blocked result never rerolls. Ordinary Outcomes determine every change.\n\n**Disable** removes only the current page’s rules. The other direction and local Line definitions stay unchanged. Changes start working after **Save**; **Discard** restores the saved configuration."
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
	rulesets: RuleSetHelp.rules,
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
	influences: InfluenceHelp.general,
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
	moves: {
		title: "Move",
		content: (
			<Markdown>
				{
					"Name weighted movement profiles here, then invoke them from an ordinary Move Outcome. Movement requirements belong to the calling Line, Outcome set and Move Outcome; profiles have no Enable/Disable. Without a target, Self wanders; a target selector approaches the nearest reachable match in the same Space. Each invocation makes at most one neighboring step, or one ordinary Apply/Receive contact. Both side cells must be free for a diagonal.\n\nAutomatic Move keeps its weighted profile until Move Reroll clears it, including when the path is blocked. An explicit profile is a one-off choice and leaves the automatic lock alone. Move Reroll clears that lock without moving. The calling Line owns timing and costs. A blocked paid Job waits without charging again; a held Item blocks the whole attempt."
				}
			</Markdown>
		),
	},
	lines: {
		title: "Lines",
		content: (
			<>
				<Markdown>
					{
						"Lines are reusable definitions owned by this Item. Each one defines a name, ingredients, Enable and Disable Conditions, and optional outcomes. A definition does not start by itself.\n\nFor example, **Cook fish** can consume Raw fish and create Cooked fish. **Enable** must pass and **Disable** must fail wherever this Line is used. Give it an always-true Enable and always-false Disable when it has no extra requirements.\n\nUse the definition from **Production** to offer a player-started job, or select it in **Interval** or **Lifetime**. Production bindings own duration, artwork, Default, visibility, interface and Influences. Timers own their countdown and reference the definition directly.\n\nSet **Weight** on each assignment in Interval or Lifetime. It controls that list's relative chance and does not belong to the shared Line definition or a player's direct Production choice.\n\nInputs can consume materials, reserve them for the action, or charge a Counter cost. Counter costs are checked when queued and paid once when work starts; cancelling work does not refund them. A query chooses one Item that can pay the full cost above its current minimum. Timer reactions use Lines without inputs; use Production for recipes and paid actions. Outcomes can create Items or perform other actions. **Remove** removes the exact Item running the outcome, wherever it is at that moment. It has no target selector. Lifetime reaching zero does not remove an Item by itself. Each outcome set and individual result has its own Enable and Disable Conditions: sets qualify before weighted selection, while individual results qualify after their roll succeeds. A failed result Condition skips that result without a replacement roll. If an admitted Outcome cannot settle, the whole attempt rolls back.\n\nDuplicate creates a new definition with a fresh identity. Removing a definition still referenced by this Item must be resolved before Save. Disabling a capability never deletes its definitions."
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
					"Production offers local Lines as jobs the player can start. Create the recipe in **Lines**, then enable Production and use **+** to add a binding. Choose the Line in its selector. Each binding has its own duration, artwork, interface and visibility. Adding a definition alone does not offer it to the player.\n\nFor example, define **Cook fish** once with its ingredients and result, then bind it with a 20-second duration.\n\n- **Queue capacity** limits accepted work, including the active job.\n- **Default** selects the main binding used by the Item's Simple or Direct interface. Only one binding can be Default.\n- **Show** must pass and **Hide** must fail for the binding to be visible. The Line's Enable and Disable Conditions still decide whether it can run.\n- **Default** interface shows ingredients; **Simple** keeps the controls and hides the ingredients. The requirements still apply.\n- **Influences** change this binding's duration when their Conditions pass. Multipliers combine first, followed by fixed time changes. The resulting duration is captured when a job starts.\n\nRemoving a binding or disabling Production keeps its definition in **Lines**. Save keeps your changes; Discard restores the saved configuration."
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
					"Lifetime gives each Item a countdown, such as a Campfire that burns for five minutes. Set its duration and use **+** to choose local Lines for the moment it ends. Create those definitions in **Lines** first.\n\nThe countdown continues in storage. When it reaches zero, the Item attempts one available Line from this list once. Each Line's Enable and Disable Conditions determine availability; this assignment's Weight determines the relative chance when several are available. Use Lines without inputs here.\n\nFor example, a Campfire's Line could create Ash and use **Remove** to remove that exact Campfire. Lifetime alone leaves the Campfire in place; its Interval and Production can continue. An unavailable or blocked reaction is not retried. The timer owns the countdown; its reference adds no separate production duration, Default or interface.\n\nDisabling Lifetime removes the timer and its references, keeping the local Line definitions."
				}
			</Markdown>
		),
	},
	interval: {
		title: "Interval",
		content: (
			<Markdown>
				{
					"Interval lets an Item attempt an action repeatedly. Set the duration between attempts, then use **+** to choose local Lines. Create the definitions in **Lines** first.\n\nFor example, a Tree can attempt **Grow fruit** every 30 seconds. At each attempt, one available Line is chosen. Its Enable and Disable Conditions determine availability; this assignment's Weight sets the relative chance when several Lines are available.\n\nUse Lines without inputs here. Each attempt applies the Line’s outcomes without creating a job. An unavailable or blocked attempt is skipped; a later pulse is a new attempt. The timer reference has no separate production duration, Default or interface. Time away from the Board does not build up missed attempts.\n\nDisabling Interval removes the timer and its references, keeping the local Line definitions."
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
					"Choose the Item's Material.\n\n**Base tile scale** sizes its Artwork inside one Board tile. 1 uses the full image canvas; 0.5 uses half. Transparent space around an image counts toward its size. Scaling changes how the Item looks, not how many cells it occupies.\n\nThe Material owns its Artwork, surface maps, **Emissive**, **Bloom** and **Glow**. An emissive map can make selected parts, such as eyes, remain visible in complete darkness without lighting their surroundings."
				}
			</Markdown>
		),
	},
	chain: {
		title: "Chain",
		content: (
			<Markdown>
				{
					"Follow what can come from this Item: recipe results, interaction replacements and Spaces.\n\n- **Direct effects** starts with this Item. Later steps group the relationships by their source. Each source and recipe appears once, with its results beside it.\n- Amounts, alternative output sets, roll chances and conditions stay separate. A Guaranteed roll still needs its recipe and conditions to apply.\n- One step is one authored relationship, not a gameplay action or a duration. Choose how far to look, from one to twelve steps.\n- Open an Item to inspect it, or an outcome's source link to edit that exact occurrence.\n- A limit notice means the displayed subgraph is incomplete.\n\nThis view describes authored possibilities without evaluating gameplay. Use **Paths** for routes to the discovered destinations and **Connections** for direct relationships and requirements."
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

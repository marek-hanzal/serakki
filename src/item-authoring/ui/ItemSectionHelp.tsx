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
						"Set the Item's name, description and how its controls appear to the player. Use the other tabs to add recipes, timers, a limited supply of Units, artwork and merges.\n\nEach Board cell holds one Item. **Show all** opens a section's full details; **Edit** opens its settings.\n\nMerges can still work when Production, Lifetime or Interval is turned off."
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
					"Add the jobs a player can start on this Item, such as crafting a tool or harvesting a crop. Each production line is one recipe with its own duration, ingredients, conditions and results.\n\nFor example, a Campfire could offer **Cook fish** and **Boil water**. Each recipe can need different materials and take a different amount of time.\n\n- Mark one recipe as **Default** to make it the main recipe. The Item's **Simple** interface shows controls for this recipe; the **Default** interface shows all visible manual recipes.\n- Ingredients can be consumed, borrowed for the job, or paid for with Units. Choose named Conditions for **Enable**, **Disable**, **Show** and **Hide**. Enable must pass and Disable must fail for the recipe to run; Show must pass and Hide must fail for players to see it.\n- Add shared **Influences** with **+** to change production time conditionally. For example, **Pollution** can slow several crop recipes when smoke is nearby. The bin removes only the assignment. Multipliers combine first, then fixed time changes are added. The resulting time is captured when a job starts and stays with that job.\n- Results can be certain or left to chance. Use separate outcome sets for alternative results, and rolls for results that can happen together. Each set and each result has its own **Enable** and **Disable** Conditions. A set must qualify before the weighted choice; a result must qualify after its roll succeeds. A blocked result is skipped without choosing another in its place.\n- Jobs started by Lifetime, Interval and Units use the same queue. A job that is already running counts toward the queue limit.\n\n### Adventure trick: a time travel lever\nMini's library changes a room between Past, Present and Future using ordinary recipes. The game clock does not change; the objects tell the story.\n\n1. Create an Item for each state of the lever and each object that changes: for example, a dry Fern in Present, a flourishing Fern in Past and a decayed Fern in Future.\n2. Give each lever state **1 Unit**, **Queue capacity 1** and **Wait for output**. Add a recipe such as **Turn to the Past**, taking three seconds. Its inputs consume one of each current room object, using **Any** distance to find them on this Board, plus **1 Self Unit** to end the current lever state.\n3. In one **Guaranteed** roll, create the Past lever and all Past objects. On each **Drop - Local** result, set **Target space** to this room's named Space, then use **Drop origin X/Y** to put the new objects back around their intended positions. These positions are starting points; occupied cells can push the result nearby.\n4. Create a RuleSet for anything that must be present, such as a repaired clock, and write helpful hints on its Rules. Put the RuleSet in a named Condition and select that Condition for the recipe’s **Enable**. Keep **Disable** on Never unless another requirement should veto it.\n5. Add the reverse recipes to the other lever states. Set **Line interface → Simple** if the player should see the controls without a list of room objects to deliver.\n\nTransform only the named objects, so unrelated belongings stay as they are. Keep separate recipes or state variants when something must survive the change, such as a lamp being off or a book's key already being taken. Otherwise, switching time could give the player the key again."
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
				{
					"**Lifetime** gives each Item a countdown. When the time runs out, the Item ends. For example, a Campfire can burn for five minutes and leave Ash behind.\n\nChoose the duration and whether the countdown starts enabled. Rules can pause or resume it independently of Interval. The countdown continues while the Item is stored.\n\nAdd Lifetime lines to choose what happens at the end. If several are available, one is chosen according to their Weights. The Item's ending setting decides whether it finishes work already in its queue or cancels it.\n\n### Adventure trick: a lever opens a secret door\nLifetime can act as a short, conditional scene change. Mini's sliding bookcase uses two Items: **Closed Sliding Bookcase** and **Open Sliding Bookcase**.\n\n1. Create **Lever — Off** and **Lever — On**. Give both **1 Unit** and **Wait for output**. Each has a zero-second Default recipe that spends **1 Self Unit** and creates the other lever state. Use the **Simple** Item interface for its single recipe.\n2. Give the Closed Bookcase a **0.1-second Lifetime** with **Status → Disabled**. Add an **Enable** rule: **Lever — On exists**, at **Any** distance on the same Board.\n3. Add a Lifetime line with a **Guaranteed**, **Drop - Local** result that creates one Open Bookcase. Leave **Target space** empty. When the lever is On, the Closed version ends and the Open version appears in the same cell, so it looks like the bookcase has opened.\n4. Mirror this on the Open Bookcase: enable its short Lifetime when **Lever — Off** exists, then replace it with the Closed version in the same cell.\n\nTo make it a doorway, give the Open Bookcase a Default recipe with a **Space** result leading to the next room and use the **Direct** Item interface. Clicking it takes the player through; the Closed version has no travel recipe.\n\nThe two lever Items remember the switch position, and the two Bookcase Items remember whether the doorway is open. Give each state a distinct picture or description so the player can read the change. For a change without a countdown bar, use the Interval example in its page help instead."
				}
			</Markdown>
		),
	},
	units: {
		title: "Units",
		content: (
			<Markdown>
				{
					"Give each Item a supply that can be used up, such as health, fuel or charges. **Units** sets how much a newly created Item starts with.\n\nWhen the last Unit is spent, the Item ends. Add production lines here to choose what happens then. If several lines are available, their weights decide how likely each one is to be chosen."
				}
			</Markdown>
		),
	},
	interval: {
		title: "Interval",
		content: (
			<Markdown>
				{
					"**Interval** lets an Item try a job automatically at regular intervals. For example, a Tree might try to grow Fruit every 30 seconds.\n\nChoose the time between attempts and add Interval lines for the jobs it can run. Each job’s Enable and Disable Conditions decide whether it is available. If several are available, one is chosen according to their Weights.\n\nThe job still needs its ingredients and room in the shared queue. Time spent off the Board does not build up missed attempts to run later.\n\n### Adventure trick: change state without a progress bar\nUse an Interval check and a single Unit when an object should change as soon as a condition is met, without showing a countdown on the Board. Mini uses this to reveal a supply cart when the mine lamps are lit.\n\n1. Create the waiting state, such as **Dark Siding**, and the result, such as **Cart Revealed**. Give the waiting state **1 Unit**, **Wait for output** and no Lifetime.\n2. Add an Interval, for example **0.3 seconds**. In its Interval line, set **Production time → 0**, add an input that spends **1 Self Unit**, and create one Cart Revealed Item in a **Guaranteed** roll.\n3. Create a RuleSet that requires the lit Lamp Item on this Board, place it in a Condition, and select that Condition for the line’s **Enable**. Choose an always-true Condition for **Hide** if players should not see it as a recipe.\n\nWhile the lamp is absent, the object waits. Once it is present, a check starts the instant job, spends the last Unit and changes the object once. The Interval itself has no Board progress bar; with no Lifetime and no timed job, there is no countdown to display. A nonzero Production time would bring the job's progress bar back.\n\nThe condition checks the **lit Lamp Item**, not the brightness of its glow or the Atmosphere. Create a reverse state and rule if the object should change back when the lamp goes out."
				}
			</Markdown>
		),
	},
	lighting: {
		title: "Lighting",
		content: (
			<Markdown>
				{
					"**Lighting controls how this Item lights its surroundings.** Enable **Emit light**, choose a color, strength and circular radius. The light fades smoothly to zero at the edge of its radius. Several lights add together.\n\nA light does not need a visible glow: a chest or crystal can light the room using these settings alone. Configure **Emissive** and **Bloom** on the selected Material to make its surface glow. They do not illuminate the Board or other Items.\n\n**Cast shadows** controls whether this Item draws a shadow when other lights are present. Nearby shadows merge into one soft shape, so overlaps do not become darker. Turning it off does not stop the Item from receiving or emitting light.\n\n**Contact shadow** adds a soft patch just beneath the picture, helping the Item feel grounded. Choose its color here; white removes the darkening. Its shape follows the Item and fades into darkness with the ground. It also works with Cast shadows off.\n\n**Shadow offsets** align the shadows with the picture. The shadows keep the shape of the picture and move away from nearby lights. At 0 they follow the picture; X = 25 shifts them a quarter of a tile right, and Y = −25 shifts them up. The Item image stays where it is, and changing its size does not change this offset."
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
					"Follow what can come from this Item: recipe results, merge replacements and Spaces.\n\n- **Direct effects** starts with this Item. Later steps group the relationships by their source. Each source and recipe appears once, with its results beside it.\n- Amounts, alternative output sets, roll chances and conditions stay separate. A Guaranteed roll still needs its recipe and conditions to apply.\n- One step is one authored relationship, not a gameplay action or a duration. Choose how far to look, from one to twelve steps.\n- Open an Item to inspect it, or an outcome's source link to edit that exact occurrence.\n- A limit notice means the displayed subgraph is incomplete.\n\nThis view describes authored possibilities without evaluating gameplay. Use **Paths** for routes to the discovered destinations and **Connections** for direct relationships and requirements."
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
					"Find where this Item is used and what it can produce. Choose the kind of connection you want to see, then optionally narrow it to another Item.\n\n- **All relationships** shows uses in recipes, rules, merges and Spaces.\n- **Merges into** shows what this Item can be dropped onto. **Accepts merge from** shows what can be dropped onto it.\n- **Inputs** and **Required by** show recipe materials and Unit costs.\n- **Produces** and **Produced by** show recipe results and replacements.\n- **Rule references** and **Referenced by rules** show conditions that mention an Item without necessarily using it up.\n\nFollow an arrow to understand its direction. Open **Details** to see the amounts, chances and conditions. Use the recipe or section link to edit the place that creates the connection."
				}
			</Markdown>
		),
	},
};

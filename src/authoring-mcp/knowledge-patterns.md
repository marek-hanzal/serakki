# What You Can Build

Combine buildings into production chains, then let players prepare resources by hand through Merges and construct buildings from blueprints or direct recipes. A direct recipe can reward discovery with lower costs or shorter waits if authored that way. Pollution, disease, and other environmental effects can disrupt production, while friendly and hostile creatures move through the same Board and react to it: a wolf may eat sheep, or a bear may threaten a hive. Players can fight those threats through authored Merges. These systems can interact in one economy rather than separate minigames.

## Design from principles, not examples

The gameplay examples in this guide show what the engine's primitives can express; they are not recipes to copy into another game. Extract the underlying pressure and player decision first, then find several ways those mechanics could serve the requested theme. Decide which problems belong in which Spaces, where Items and routes should start, and how production, movement, scarcity, and consequences connect. Choose concrete names, recipes, and layouts only after that design makes sense. Serakki's animals, mines, and buildings are examples of authored content, not required pieces or built-in systems.

For instance, a central objective could be represented by an Item with a finite Lifetime: the player must prepare the world before its expiry outcome changes it. A nonrenewable source could force a choice about which production branch gets its limited Units, whether to move supplies to another Space, and what remains possible after the source runs out. These illustrate time pressure and irreversible allocation, not a prescribed quest or resource system. Make the intended choices legible, account for Board capacity and return routes, and test whether the proposed paths actually work on the Studio Board rather than assuming an authored connection guarantees playability.

# Authoring Patterns

## Navigation and Portals

Hint: Space Outcome, Space Merge, Inventory Destination, Reset Space Outcome

A Space outcome navigates the player to its selected instance. A Reset Space outcome rebuilds an instance without navigating. Receiver-owned Space Merge transports Items independently.

- **Both:** Give the portal Line a Space outcome and its Item a receiver-owned Space Merge. Point both at the same named global Space or Inventory Space UID. Resetting the transport destination in that Merge would erase the moved Item.
- **Player only:** Keep the Space outcome and omit receiver-owned Space Merge. The portal provides no general dragged-Item transport, as useful for equipment-restricted dungeons.
- **Split route:** Deliberately give player and Items different destinations for a puzzle. Configure each return route separately.

## Adventure Scenes: Switches, Doors and Time Travel

These patterns use ordinary Item states and recipes. They are drawn from Serakki Mini's library and mine; the names and Space UIDs belong to that game, not to the engine.

### A lever opens a secret door

Create separate Off/On lever Items. Give each one Unit and `Wait for output`; its instant Default recipe spends one Self Unit and creates the opposite state. Mini's Closed/Open Sliding Bookcase Items each have a disabled 0.1-second Lifetime. An Enable rule checks for the opposite lever state anywhere on the same Board. Expiry removes the old Bookcase and a Guaranteed local drop creates the other state in the same cell. Leave Target space empty so the outcome uses the departed Bookcase position; visually, one bookcase opens or closes. The Open Bookcase also has a Direct Default recipe with a Space outcome to enter the archive. The Closed version has no travel recipe. These Item variants hold the switch and doorway states without a separate quest flag.

### A time lever transforms selected room objects

Mini's Past/Present/Future selectors each offer three-second recipes that consume seven current room objects and one Self Unit. One Guaranteed roll creates the next selector plus the seven objects in their new age. Set Target space to the room's Space UID and choose Drop origin X/Y for each result; these are placement origins, not reserved cells. Use Enable rules and hints for prerequisites such as the repaired clock. Line interface Simple hides the delivery list while keeping its requirements. Mini uses separate recipes to preserve the lamp's switch state. For a reward such as a key taken from a book, keep separate Item states and recipes so revisiting an age does not recreate the reward. Unlisted belongings stay untouched. This is a change of Item states, not a change to the game clock.

### A conditional change without a Board countdown

Give the waiting Item one Unit, Wait for output, no Lifetime, and a short Interval. Its zero-duration interval line checks the condition, spends one Self Unit and drops the replacement. Mini's mine siding uses a 0.3-second check for a lit Lamp Item to reveal the supply cart. There is no Board Interval progress bar; without Lifetime or a positive-duration job, this waiting state has no countdown bar. A nonzero job duration would show job progress. The rule checks the specific lit Item, not its visual glow or atmosphere brightness. Add a separate reverse state if the change should be reversible.

## Wandering Through Portals

Hint: Move Outcome, Interval, Space Merge, Inventory Destination, Item States

A creature can cross Spaces without a scripted spawn: let its interval Move land on a portal whose Space Merge transports it. The same instance can return through another portal. A Ghost may bump into a haunted castle's exit Door and emerge outside; give the castle entrance a Space Merge back to its named global interior or instance-owned Inventory. Movement distance and Board layout determine whether the Ghost can reach each portal, but Move does not guarantee when it will.

An Unlocked Door can let both player and Ghost leave; a Locked Door variant can omit Item transport. Let the player use an ordinary exit Line or spend a Key to lock the Door before leaving. If they leave it unlocked, the Ghost may follow later. Provide an unlock route if return access matters.

## Gateways and Changing Worlds

Hint: Weighted Outcome Sets, Space Outcome, Reset Space Outcome, Random Item Placement

A Gateway can offer portals to farms, mines, shops, or tents. For a variable farm, give its portal Line weighted Reset Space outcomes that apply one of several definitions to the farm's named global Space, then navigate the player there. Chests or starter Items can scatter random supplies, creating a world that feels generated anew. One roll can reset several named global Spaces, even the whole addressed world; plan return routes and anything that must survive those resets.

## Containers and Inventories

Hint: Inventory and Previous Space outcomes, Space Merge, Board Space, Move Outcome

1. Give the container a Line with a Space outcome targeting Inventory and a Space; this opens its own room.
2. Put an exit Item in that Space with a `space: "previous"` Line outcome to return the player.
3. Give the container a receiver-owned Space Merge targeting Inventory with the same Space, so dragged Items enter that room.
4. Give the exit Item a receiver-owned Space Merge to Previous Space, so dragged Items can leave. Without previous navigation, player return does nothing and Item transport rejects the drop.

A Caravan or mischievous Chest can wander with interval Move while its instance keeps the same Inventory and contents. A collision Merge that destroys the owner also destroys its Inventory recursively.

## Rooms, Dungeons, and Minigames

Hint: Board Space, Reset Space Outcome, Merge, Lifetime

Build a dungeon from addressed Spaces with distinct Spaces, sizes, puzzles, and portals. It need not be an Inventory: fixed addresses allow revisits. Since `Previous Space` remembers only the last navigation, a multi-Space dungeon's final exit needs the outside world's fixed address; give dragged Items a Space Merge there if they should leave too.

For a key puzzle, route the player through a portal Line while its Space Merge sends the dragged Key elsewhere. Provide paths for them to reunite at a Chest opened by directional Merge. If its loot is in an Inventory, give that room an exit for both player and Items as described under Containers and Inventories.

A Chest or loot-carrying creature can wander with Move, turning a fixed puzzle into an interception problem; its Inventory stays with that instance.

For a timed room, give an Item finite Lifetime and an `item-termination` Line whose Reset Space outcome replaces the room. A collapse removes contents and exits but does not move the player. Provide an escape route unless loading an earlier save is intentional; the game has no dedicated hard Game Over and keeps autosave, manual save, and older checkpoints.

## Timed World Transitions

Hint: Lifetime, Item Termination, Rules, Reset Space Outcome

For dawn or a timed ending, place a Moon Item with finite Lifetime beside a success marker such as a Lit Beacon. Give it mutually exclusive `item-termination` Lines: enable the good result when the marker exists, and disable the bad result under that condition. Their Reset Space outcomes can remake the chosen Space into dawn or disaster. Without exclusive Rules, weights choose the ending by chance.

## Interdependent Production Chains

Hint: Line Inputs, Item Outcomes, Jobs, Rules, Board Capacity

Build an economy as a network of producers: a mine supplies ore and a coal source fuel to a foundry, whose ingots feed a tool workshop. Lines define each stage's inputs, runtime, and outputs; Jobs coordinate them, while Rules and Interval can gate or automate steps. An authored dependency does not transport Items by itself, so plan where outputs land.

## Alternative Production Routes

Hint: Line Inputs, Runtime, Item Outcomes, Directional Merge, Lifetime

Give one producer several Lines for the same product with different inputs, runtimes, and equipment cycles. Serakki's Copper Mine spends a Candle for slower extraction; its faster route spends a lit Lantern and returns an Empty Lantern. A Candle can refill it, while an unused lit Lantern eventually goes out. Both routes spend a mine Unit: the player chooses simpler preparation or faster production with upkeep.

## Item-Based Costs and Gates

Hint: Material Input, Rules, Item Outcome

There is no built-in global gold or mana balance. An Item's value comes from what a recipe or gate requires, so authors can make key resources act as currency without a special currency system. Serakki represents work and expertise with Labor and Knowledge Items: building a forge can require both, alongside physical materials. Use Line inputs when the cost should be consumed or reserved; use Rules when mere presence should unlock an action.

Tiers are an optional authoring convention, not an engine rank. Ordinary work might accept Labor Tier 1, while a precise masterwork requires Labor Tier 4; Knowledge and other resources can use the same idea. Each tier is an authored Item, and recipes must explicitly request the intended one. Authors decide whether tiers exist and how to obtain them.

## Item-Based Quests

Hint: Item Line, Material Input, Units Input, Item Outcome, Directional Merge

There is no dedicated Quest system. A Quest Item can own a Line that requires requested goods, spends its own Unit when the Job starts, and produces rewards on completion. This makes the contract a physical Board object whose cost includes the space it occupies. Offer a discard interaction when quests are optional: in Serakki, dragging an unwanted Quest onto a burning campfire consumes it.

## Merge-Based Resource Bundles

Hint: Explicit Merge, Target Replacement, Line Outcome, Board Capacity

Merges can form upgrade chains or practical bundles: dragging Wood onto Wood can consume one piece and replace the other with a Wood Stack. Since Items do not stack automatically, bundles free Board cells and act as higher-value resources. Give each bundle a Line to split it again; authors choose how many tiers and which producers accept them. Splitting needs room for every component.

## Perishable Supply and Packaging

Hint: Lifetime, Item Termination, Directional Merge, Target Replacement

Perishability belongs to the authored Item state. Lifetime can turn goods into spoiled variants; packaging through Merge can give them a longer lifetime or none. In Serakki, loose Grain Seed spoils sooner than Sack With Grain Seed, Raw Game Meat spoils, and Laboratory Glassware With Milk has no timer. Storage and processing matter because overproduction may spoil before use.

## Preservation by Proximity

Hint: Lifetime, Disable Rule, Item Query, Item Termination

To make a perishable Item react to preservation, give its Lifetime a Disable Rule whose `exists` query finds a cooling Item at `close` distance. For example, placing an Icebox beside Raw Game Meat pauses the meat's spoilage clock. Moving the Icebox away resumes the same remaining Lifetime; expiry can still select a termination Line that produces Spoiled Raw Game Meat. The meat keeps its identity and time already spent, so the player can protect supplies temporarily without repackaging or resetting their freshness.

## Hands-On Crafting Chains

Hint: Directional Merge, Source Action, Target Replacement, Item Outcome

Build a manual recipe as a sequence of Item states and directional Merges. For a stew, the player gathers wood, lights a prepared hearth, heats a water-filled pot, chops harvested vegetables on a cutting board, and adds them with meat obtained by hunting. Each step can consume an ingredient and replace the receiving Item with its next state; reusable tools can survive. The intermediate Items make preparation, order, and required supplies visible on the Board. A Lifetime timer or Line can add a waiting step if cooking should take time.

## Prepared Resource Loops

Hint: Merge, Units Input, Item Termination, Line Trigger

Prepare a finite resource by hand, then let a nearby producer repeatedly spend its Units through a `target` input, manually or at Interval pulses. On depletion, a terminal Line can create an empty version to prepare again. In Serakki, Compost and Corn Kernels prepare an Empty Corn Field; a nearby Corn Farm spends the planted field's Units, then depletion returns the empty field. Sheep Pen and Sheep Farm use the same restocking cycle.

## Prospecting and Resource Renewal

Hint: Units Depletion, Item Termination, Line Inputs, Reserve, Weighted Outcomes

Finite deposits can lead to exploration rather than endless extraction. Serakki's Copper Mine depletes into an Empty Mine; with reusable Resource research, the player can spend that site's last Unit and work time to establish a new Copper or Iron Mine. For additional deposits, author an exploration Line that requires scouting work, time, or nearby terrain and may find a source—or nothing. The Line still creates an Item outcome, but the player has to organize the search and choose where to invest rather than receiving free resources on a timer.

## Triggered Production Bursts

Hint: Directional Merge, Target Replacement, Interval, Weighted Outcome Sets, Lifetime

A one-time payment can turn an Item into a temporary producer. In Serakki, dragging a Coin onto Well With Beer creates Wishing Well With Beer: its interval Line draws weighted beer-related outputs until lifetime expiry returns an Empty Well. The same pattern suits a ritual, festival, or reward fountain; duration and weights shape the event.

## Autonomous Behavior

Hint: clock-interval, Move Outcome, Directional Merge, Distance Query

Use weighted `clock-interval` Lines, Move, Rules, and distance queries to react to surroundings. A wolf can wander as the same instance, then land on a Sheep and trigger the Wolf's matching directional Merge to produce bones or meat. Other Lines can react to nearby Items without a collision.

Tune encounters through Interval, Line weights, Move distance, and Board layout. A Move randomly chooses among eligible cells; weighting its Line does not favor a particular target, and it may find no destination at all. Check the scenario on a live Board, and give essential encounters a deliberate route or player action instead of relying on a lucky collision.

## Temporary Containment

Hint: Directional Merge, Target Replacement, Lifetime, Item Termination

A trap can buy time without removing a threat permanently. In Serakki, a Ghost merged onto an Empty Bed becomes a Haunted Bed, which releases the Ghost and Bed after its Lifetime. A Bed With Teddy Bear holds the Ghost longer before releasing both. The prepared target determines the length of the safe window; the player still needs a plan for what escapes later. Move can make such an encounter happen when the wandering source lands on a matching target.

## Cascading Consequences

Hint: Directional Merge, Move Outcome, Item Outcome, Lifetime, Weighted clock-interval Lines, Rules

One interaction can solve an immediate problem and create a delayed one. In Serakki, a Bear merged onto a Beehive becomes Bear Chased By Bees; after its Lifetime it becomes a Sick Bear. A lower-weight interval Line can emit Disease, unlocking sickness behavior in nearby Sheep; eventual remains occupy the Board too. The Bear's Move may trigger its Beehive Merge through collision. A treatment Line or hand-crafted herb cure can contain the resulting disease.

## Primitive Combat and Wounded States

Hint: Directional Merge, Source/Target Units Spend, Target Replacement, Lifetime, Weighted Termination Lines

Combat can be an authored interaction rather than a separate system. Dragging a Bow onto a Bear can spend one Bow Unit as ammunition and one Bear Unit as health; depletion can run the Bear's terminal outcome. A Sword Merge can instead replace the Bear with a Wounded Bear, changing its behavior and threat. Give that state finite Lifetime and weighted `item-termination` Lines: one may produce rotten meat when it dies, another may recreate a healthy Bear. A replacement with Units inherits the target's already spent Units, so choose the wounded variant's supply deliberately.

## Pollution and Reactive Production

Hint: Item Outcome, Move Outcome, Weighted clock-interval Lines, Units Input, Distance Query, Disable Condition

A heavy-industry producer can consume coal and raw ore, then emit an Air Pollution Item alongside its product. Give the pollution one Unit and weighted interval Lines: a common drift uses Move to relocate the same cloud; a rarer dispersal spends its Unit without replacement. Nearby farms can query for pollution and disable production through their Line's Disable Condition. This creates a reason to build a purifier whose Line consumes nearby pollution, possibly requiring a filter or other supply.

## Waste Management

Hint: Item Outcomes, Interval, Item Termination, Line Inputs, Board Capacity

Production, animals, and accidents can leave physical waste on the Board: Serakki includes Bio-Waste, Waste, Toxic Waste, and Clutter. Even harmless debris occupies cells needed for work and new Items. For a small domestic example, a Beagle Puppy tearing a pillow periodically scatters Cotton Wool and Cotton Fabric, then returns to its ordinary state when its lifetime ends. Give such byproducts a deliberate fate: collection, reuse as materials, processing in a dedicated building, or disposal. Waste can become a useful secondary supply chain; leaving it unmanaged makes space and cleanup part of the economic challenge.

## Escalating Hazards

Hint: Interval, Weighted Lines, Chance Roll, Item Outcome, Board Capacity

Give a hazard an interval Line that creates more of itself; weights or chance rolls make spreading uncertain. New copies can spread too, pressing the player to contain them before they fill the Board. Design the threat and its cleanup route together.

# Discovery

## Choosing a Graph Tool

Hint: graph_search, graph_connections, graph_operations, graph_path, graph_flow, graph_traverse, graph_batch, graph_schema_json

Start with `graph_search` to find titled node IDs by name or exact identity. Item search also matches descriptions and keywords/aliases. Use `graph_connections` for direct relationships, `graph_operations` to list/filter/count/group authored operations without a root node, and `graph_traverse` for a broader structural neighborhood. Traversal beyond one hop requires explicit nonempty edge kinds. Lines expose four authored Condition UIDs through `enableConditionUid`, `disableConditionUid`, `showConditionUid` and `hideConditionUid` filters. Their `line-condition` edges retain the exact gate in `conditionField`; follow `condition-ruleset` and then `rule-reference` to inspect Item queries. Graph never evaluates these gates or expands shared queries into fake direct Line-to-Item edges. The `enable` boolean filter applies only to Lifetime. Bound duration Influences add `line-influence` reference edges with zero-based `influenceIndex`; use `participant: "influence:<UID>"` and `role: "reference"` to find their Lines. Follow `influence-condition` and `condition-ruleset` to inspect requirements. Graph reports the Line’s authored base duration and never determines Influence activity or effective duration.

Outcome sets and leaves each bind required `enable`/`disable` Condition UIDs. `outcome-set-condition` and `outcome-condition` keep these as separate reference occurrences under the owning Line or Merge, including termination Lines and chance-zero rolls. Compact metadata exposes `outcomeConditionField`; full operation hydration retains exact set/roll/outcome positions and gate values. Use `participant: "condition:<UID>"` with `role: "reference"` to discover owners, then follow the shared Condition/RuleSet relationships for Item queries. These references never become flow inputs or outputs, and no direct owner-to-Item relationship is invented from a shared query. Lifetime alone retains inline rules.

`graph_path` follows structural relationships, potentially through a shared owner or backwards along a production edge. `graph_flow` instead binds each directed source/output step to the same operation and exposes its scoped rules, scheduling context and stochastic facts. Neither evaluates inventory, rule satisfaction, consumption state or gameplay feasibility. Disabled operations, zero-chance branches and missing references remain inspectable. A Move outcome moves an existing instance, so output participation does not by itself prove production.

Use `graph_batch` for 1–8 uniquely named focused queries on one immutable snapshot. Each entry is `{ id, query: { kind, ...focusedFields } }`; the focused tools omit `kind`. Results, errors and truncation are independent per entry; stale batch revision/snapshot pins reject the request before any query runs.

Read precise contracts selectively with `graph_schema_json({ pointer: "/semantics/flow" })`, replacing `flow` with `search`, `connections`, `operations`, `aggregation`, `participants`, `path`, `traverse`, `batch` or `hydration`. `/querySchema` supplies the query shapes; `/examples` supplies calls. A fragment omits its parent constraints: also read `/admission` and the complete relevant schema for full tool admission.

## Graph Counts, Continuation and Hydration

Hint: Cursor, revision, snapshotId, graph_operations_json, truncated, unknown, aggregate, seconds

Every graph result carries project, revision and snapshot identity. Connections, operation lists/groups and audits may return a Cursor: repeat the same query and filters with that cursor and the returned `revision`/`snapshotId`. Changed filters, stale pins or expired session tokens fail; rediscover after expiry. Snapshot identity detects external changes even when revision stays equal. Paths and flows have no continuation.

No-match after interrupted exploration is `unknown`, never proof of absence. Even a successful result can omit alternatives: inspect truncation and reasons. Operation aggregation counts the whole filtered scope before paging groups; `limit` bounds groups, not the counted scope. Interrupted counts are explicit lower bounds, and partial ranked groups have no stable continuation; retry the original query with larger safety bounds. Time filters use authored seconds, not effective runtime or path duration.

Discovery returns compact facts and exact identities without authored configuration bodies. Pass selected opaque operation references unchanged to `graph_operations_json({ operationIds, revision, snapshotId })`; it hydrates 1–20 references, deduplicates repeated ones and reports missing ones. Never decode references into source positions. For complete Items use `items_json`; pair an owner Item UID with a `lineUid` for `item_lines_json`, comparing revisions before combining reads.

## Auditing Authored Item Facts

Hint: graph_audit, dangling, no-producer, no-usage, no-behavior, source-only, reference-only

`graph_audit` answers structural questions with independent producer, usage, behavior, configuration-only, reference and space facts. It does not label design errors. Optional `itemUids` scopes audited Items, while relationships outside that scope still count. Disabled/zero-chance authored operations count; placement is independent of production, Move is behavior rather than production, and bare Lifetime/Interval/Units configuration is not behavior. Read `graph_schema_json({ pointer: "/semantics/audit" })` for the exact audit definitions. List mode includes counts and up to three exact sample references per fact group; count mode omits rows. Interrupted scans report lower bounds, and frozen pages continue with the same audit/mode/UID set and returned pins.

## Finding Item Possibilities

Hint: Graph Paths, Placement/Production

Use graph discovery for broad questions such as where an Item can be found, what can be done with it, or how another Item can be obtained. Trace each possibility to its authored operation and distinguish placement, movement, and production: a bucket in a haunted castle chest is a possible find, a Carpenter's Line explains how to make one, and Move transports an existing instance. `role=output` includes Move participation and does not by itself identify a producer. Lead with the route that answers the user's intent, then mention relevant alternatives and conditions. A graph path alone does not prove runtime reachability.

## Reading Interaction Stories

Hint: Merge, Outcome, Downstream Paths

For questions about Item interactions, start with directional Merges, then inspect the surrounding graph for participant effects, replacements, outcomes, and downstream paths. Use the graph tools to gather that context yourself and answer broad requests such as “Tell me Fawn's stories” in one coherent response, without asking the user for narrower queries. Preserve conditions and alternatives: an authored possibility is not an observed gameplay event.

# Weird Stuff (Intended)

## Spaces and Inventories

Hint: Space Outcome, Space Merge, Rules

Outcomes can choose weighted Space or Inventory destinations subject to Rules, inputs, or Units costs. Since player and Item routes are independent, a dungeon can bar equipment, a black hole can admit Items but not players, or one portal can send each to a different Space. Use these primitives for mazes, searches, and puzzles.

# Serakki Tips

## Homeland Space

Hint: Space Outcome

Choose a named homeland Space as the initial global destination; point shared return routes to its definition UID.

## Order-driven Production

Hint: clock-interval, Order Item, Line Inputs

Represent a product request as a physical Order Item. Require it alongside materials on a `clock-interval` Line—for example, a corn Order, water, and seeds. Gate production on the Line. When inputs exist, the Job claims and consumes the Order; otherwise that pulse leaves no queued request and the next pulse tries again. This controls automation without a complex queue UI.

Authored destinations select named Space UIDs and operation meaning. Exact runtime instance IDs are opaque strings returned by live reads; never invent numeric destinations.

# What You Can Build

Combine buildings into production chains, then let players prepare resources by hand through Apply/Receive interactions and construct buildings from blueprints or direct recipes. A direct recipe can reward discovery with lower costs or shorter waits if authored that way. Pollution, disease, and other environmental effects can disrupt production, while friendly and hostile creatures move through the same Board and react to it: a wolf may eat sheep, or a bear may threaten a hive. Players can fight those threats through authored Apply/Receive interactions. These systems can interact in one economy rather than separate minigames.

## Design from principles, not examples

The gameplay examples in this guide show what the engine's primitives can express; they are not recipes to copy into another game. Extract the underlying pressure and player decision first, then find several ways those mechanics could serve the requested theme. Decide which problems belong in which Spaces, where Items and routes should start, and how production, movement, scarcity, and consequences connect. Choose concrete names, recipes, and layouts only after that design makes sense. Serakki's animals, mines, and buildings are examples of authored content, not required pieces or built-in systems.

For instance, a central objective could be represented by an Item with a finite Lifetime: the player must prepare the world before its expiry outcome changes it. A nonrenewable source could force a choice about which production branch consumes its limited material Items, whether to move supplies to another Space, and what remains possible after the source runs out. These illustrate time pressure and irreversible allocation, not a prescribed quest or resource system. Make the intended choices legible, account for Board capacity and return routes, and test whether the proposed paths actually work on the Studio Board rather than assuming an authored connection guarantees playability.

# Authoring Patterns

## Navigation and Portals

Hint: Space Outcome, Receive, Drop Self, Inventory Destination, Reset Space Outcome

A Space Outcome navigates the player; Reset Space rebuilds an instance without navigating. A Receive rule may author any ordinary Outcome. For Item transport, use its Dragged branch with Drop Self and an explicit destination, independently of navigation.

- **Both:** Expose a Space Outcome Line through Production, and give the portal a Receive rule selecting the incoming Item, Group or explicit Any. Its Dragged Line uses Drop Self to the same global Space or the exact target-owned Inventory. Resetting that destination afterward would erase the moved Item.
- **Player only:** Keep navigation without a general Receive transport rule. Incoming Items still follow ordinary Apply/Receive selection and caller policy.
- **Split route:** Give navigation and Item transport different explicit destinations, and author each return route separately.

Explicit global/Inventory/Previous Drop without coordinates starts nearest-free placement at the actual destination geometry center. Portals and their Lines never identify an implicit return anchor. Ordinary arrival does not execute Receive again.

## Adventure Scenes: Switches, Doors and Time Travel

These patterns use ordinary Item states and recipes. They are inspired by Serakki Mini's library and mine; the names and Space UIDs belong to that game, not to the engine. The compositions below use the current owned Line and Production model.

### A lever opens a secret door

Create separate Off/On lever Items. Each offers an instant Default Production binding to a Line whose Outcomes explicitly Remove the current lever and create the opposite state. Put Remove first when the old cell must be freed for the replacement; item outputs retain the captured origin.

Give the Closed/Open Bookcase variants a short Interval with input-free Lines gated by the opposite lever state. The selected Line explicitly Removes the old Bookcase and creates the other state at that origin. A Condition belongs to the Line, not to a paused Lifetime. The Open Bookcase can additionally offer a Direct Default Production binding with a Space outcome to enter the archive; the Closed version has no travel binding. These Item states carry the switch and doorway state without a separate quest flag.

### A time lever transforms selected room objects

A Past/Present/Future selector can offer three-second Production bindings whose Lines consume the chosen room objects. One 100% roll explicitly Removes the current selector and creates its next state plus the selected objects in their new age. Set Target space and Drop origin X/Y for each placed result; these are placement origins, not reservations. Use a named Available Condition and its hints for prerequisites such as a repaired clock.

Production interface Simple hides the delivery list while retaining the Line's requirements. Keep separate recipes or Item states to preserve a lamp's switch state or whether a book's key was taken, so revisiting an age does not recreate a reward. Unlisted belongings stay untouched. This changes Item states, not the game clock; reaching Lifetime zero does not implicitly remove the selector.

### A conditional change without a Board countdown

Give the waiting Item a short Interval and reference an input-free Line whose Available Condition detects the desired fact. For a mine siding, that can be the presence of a lit Lamp Item. Its Outcomes explicitly Remove the waiting Item and create the revealed supply cart.

There is no Interval work duration, Job or Board progress bar. A missing Condition or blocked result skips that pulse; the next pulse evaluates fresh facts. Use a separate reverse state and Line if the change should be reversible. The Condition observes the selected lit Item, not its artwork's glow; use an illumination Rule if actual incident light is the requirement.

## Wandering Through Portals

Hint: Move Outcome, Interval, Receive rule, Inventory Destination, Item States

A creature can cross Spaces without a scripted spawn: let its interval Move land on a portal whose Receive rule transports it. The same instance can return through another portal. A Ghost may bump into a haunted castle's exit Door and emerge outside; give the castle entrance a Receive rule back to its named global interior or instance-owned Inventory. Movement distance and Board layout determine whether the Ghost can reach each portal, but Move does not guarantee when it will.

An Unlocked Door can let both player and Ghost leave; a Locked Door variant can omit Item transport. Let the player use an ordinary exit Line or consume a Key to lock the Door before leaving. If they leave it unlocked, the Ghost may follow later. Provide an unlock route if return access matters.

## Gateways and Changing Worlds

Hint: Weighted Outcome Sets, Space Outcome, Reset Space Outcome, Random Item Placement

A Gateway can offer portals to farms, mines, shops, or tents. For a variable farm, give its portal Line weighted Reset Space outcomes that apply one of several definitions to the farm's named global Space, then navigate the player there. Chests or starter Items can scatter random supplies, creating a world that feels generated anew. One roll can reset several named global Spaces, even the whole addressed world; plan return routes and anything that must survive those resets.

## Containers and Inventories

Hint: Inventory and Previous Space outcomes, Receive rule, Board Space, Move Outcome

1. Give the container a Line with a Space outcome targeting Inventory and a Space, then add a zero-duration Default Production binding to it; this opens its own room.
2. Put an exit Item in that Space with a `space: "previous"` Line outcome and its own Default Production binding to return the player.
3. Give the container a Receive rule with an explicit Item/Group/Any incoming selector. Its Dragged branch references a Line with Drop Self into the target-owned Inventory using the same Space.
4. Give the exit Item a Receive rule with the intended incoming selector and a Dragged Drop Self to Previous Space. Without previous navigation, player return does nothing and Item transport rejects the drop.

A Caravan or mischievous Chest can wander with interval Move while its instance keeps the same Inventory and contents. A collision Apply/Receive interaction that destroys the owner also destroys its Inventory recursively.

## Rooms, Dungeons, and Minigames

Hint: Board Space, Reset Space Outcome, Apply/Receive interaction, Lifetime

Build a dungeon from addressed Spaces with distinct Spaces, sizes, puzzles, and portals. It need not be an Inventory: fixed addresses allow revisits. Since `Previous Space` remembers only the last navigation, a multi-Space dungeon's final exit needs the outside world's fixed address; author a Receive rule on the exit selecting the intended incoming Items, with Dragged Drop Self if they should leave too.

For a key puzzle, route the player through a portal Line while its Receive rule sends the dragged Key elsewhere. Provide paths for them to reunite at a Chest opened by Apply rule. If its loot is in an Inventory, give that room an exit for both player and Items as described under Containers and Inventories.

A Chest or loot-carrying creature can wander with Move, turning a fixed puzzle into an interception problem; its Inventory stays with that instance.

For a timed room, give an Item finite Lifetime and put an input-free Line in `lifetime.lines` as `a weighted Line with `weight: 1``. Its Reset Space outcome replaces the room. A collapse removes contents and exits but does not move the player. Provide an escape route unless loading an earlier save is intentional; the game has no dedicated hard Game Over and keeps autosave, manual save, and older checkpoints.

## Timed World Transitions

Hint: Lifetime, Item Termination, Rules, Reset Space Outcome

For dawn or a timed ending, place a Moon Item with finite Lifetime beside a success marker such as a Lit Beacon. Put mutually exclusive `{ uid, title, description?, input, outcome?, weight, available? }` candidates in its `lifetime.lines` pool: use the success Condition as Available for the good result and author an opposite Condition as Available for the bad result. Their Reset Space outcomes can remake the chosen Space into dawn or disaster. Without mutually exclusive Conditions, the available candidates’ weights choose the ending by chance.

## Interdependent Production Chains

Hint: Line Inputs, Item Outcomes, Jobs, Rules, Board Capacity

Build an economy as a network of producers: a mine supplies ore and a coal source fuel to a foundry, whose ingots feed a tool workshop. Lines define each stage's inputs, availability Conditions and outputs. Production bindings supply duration, Default and visibility, and their Jobs coordinate the work. Interval can independently consume ready Board ingredients and pay Counter costs atomically with Outcomes; it does not stage delivery or enqueue a material recipe. An authored dependency does not transport Items by itself, so plan where outputs land.

## Alternative Production Routes

Hint: Line Inputs, Runtime, Item Outcomes, Directional Apply/Receive interaction, Lifetime

Give one producer several Lines for the same product with different inputs and equipment cycles, then bind each through Production with its intended duration. A mine's slower route can consume a Candle; its faster route can consume a lit Lantern and return an Empty Lantern. Another recipe refills the Lantern, while an unused lit Lantern can go out through its Lifetime response. The player chooses simpler preparation or faster production with upkeep.

## Item-Based Costs and Gates

Hint: Material Input, Rules, Item Outcome

There is no built-in global gold or mana balance. An Item's value comes from what a recipe or gate requires, so authors can make key resources act as currency without a special currency system. Serakki represents work and expertise with Labor and Knowledge Items: building a forge can require both, alongside physical materials. Use Line inputs when the cost should be consumed or reserved; use Rules when mere presence should unlock an action.

Tiers are an optional authoring convention, not an engine rank. Ordinary work might accept Labor Tier 1, while a precise masterwork requires Labor Tier 4; Knowledge and other resources can use the same idea. Each tier is an authored Item, and recipes must explicitly request the intended one. Authors decide whether tiers exist and how to obtain them.

## Item-Based Quests

Hint: Item Line, Material Input, Item Outcome, Directional Apply/Receive interaction

There is no dedicated Quest system. A Quest Item can offer a Production binding whose Line requires the requested goods and produces rewards on completion. This makes the contract a physical Board object whose cost includes the space it occupies. Offer a discard interaction when quests are optional: in Serakki, dragging an unwanted Quest onto a burning campfire consumes it.

## Apply/Receive interaction-Based Resource Bundles

Hint: Explicit Apply/Receive interaction, Target Replacement, Line Outcome, Board Capacity

Apply/Receive interactions can form upgrade chains or practical bundles: dragging Wood onto Wood can consume one piece and replace the other with a Wood Stack. Since Items do not stack automatically, bundles free Board cells and act as higher-value resources. Give each bundle a Production binding to a Line that splits it again; authors choose how many tiers and which producers accept them. Splitting needs room for every component.

## Perishable Supply and Packaging

Hint: Lifetime, Item Termination, Directional Apply/Receive interaction, Target Replacement

Perishability belongs to the authored Item state. A one-shot Lifetime Line can explicitly Remove goods and create spoiled variants; packaging through Apply/Receive interaction can give the new state a longer Lifetime or none. In Serakki, loose Grain Seed spoils sooner than Sack With Grain Seed, Raw Game Meat spoils, and Laboratory Glassware With Milk has no timer. Storage and processing matter because overproduction may spoil before use.

## Preservation as Item States

Hint: Lifetime, Cooling, Refrigeration, Packaging, Item State

Lifetime has no Condition-gated or proximity-based pause. Model preservation through explicit Item states: an Apply/Receive interaction can turn raw food into a chilled or packaged variant with a longer Lifetime or no timer. Give each state its own intended ending Lines. This creates the new state's normal lifecycle; do not describe it as suspending and later resuming the old Item's remaining freshness. A Condition on an ending Line controls that result, not the countdown itself.

## Hands-On Crafting Chains

Hint: Directional Apply/Receive interaction, Source Action, Target Replacement, Item Outcome

Build a manual recipe as a sequence of Item states and Apply rules. For a stew, the player gathers wood, lights a prepared hearth, heats a water-filled pot, chops harvested vegetables on a cutting board, and adds them with meat obtained by hunting. Each step can consume an ingredient and replace the receiving Item with its next state; reusable tools can survive. The intermediate Items make preparation, order, and required supplies visible on the Board. A Lifetime timer can schedule a later change, or a Production binding can supply work time when cooking should require a Job.

## Triggered Production Bursts

Hint: Directional Apply/Receive interaction, Target Replacement, Interval, Weighted Outcome Sets, Lifetime

A one-time payment can turn an Item into a temporary producer. In Serakki, dragging a Coin onto Well With Beer creates Wishing Well With Beer: its Interval Line draws weighted beer-related outputs, while its one-shot Lifetime Line explicitly Removes the temporary Well and creates an Empty Well. The same pattern suits a ritual, festival, or reward fountain; duration and weights shape the event.

## Autonomous Behavior

Hint: Interval, Move Outcome, Lock Outcome, Directional Apply/Receive interaction, Target Selector

Author a Move Outcome directly on a local Line. Omit its target to Wander, or select Sheep to approach the nearest reachable Sheep in the same exact Space. Put availability Conditions on the Line, Outcome set or Move Outcome and bind the Line through `interval.lines`. A wolf remains the same instance and takes one neighboring step/contact per invocation. Contact can trigger the Wolf’s matching Apply rule to produce bones or meat. Other Lines can react to nearby Items without contact.

Tune encounters through Interval timing, candidate-reference weights, Outcome weights/chance, target selectors and Board layout. Use a Lock Outcome to keep the selected movement Line in its consumer pool until its unlock Condition passes. Every Move uses its own authored destination. Every step searches again for a concrete matching Item from the current cell, with diagonal corner checks and stable row/column ties. A blocked paid Job waits without charging again; Interval consumes that pulse. Check the scenario on a live Board, including unreachable targets and rejected contact.

## Temporary Containment

Hint: Directional Apply/Receive interaction, Target Replacement, Lifetime, Item Termination

A trap can buy time without removing a threat permanently. In Serakki, a Ghost applied to an Empty Bed becomes a Haunted Bed, whose Lifetime Line explicitly Removes the Haunted Bed and creates the Ghost and Bed. A Bed With Teddy Bear holds the Ghost longer before releasing both. The prepared target determines the length of the safe window; the player still needs a plan for what escapes later. Move can make such an encounter happen when the wandering source lands on a matching target.

## Cascading Consequences

Hint: Directional Apply/Receive interaction, Move Outcome, Item Outcome, Lifetime, Weighted Interval Lines, Rules

One interaction can solve an immediate problem and create a delayed one. In Serakki, a Bear applied to a Beehive becomes Bear Chased By Bees; its Lifetime Line can explicitly Remove that state and create a Sick Bear. A lower-weight interval Line can emit Disease, unlocking sickness behavior in nearby Sheep; eventual remains occupy the Board too. The Bear's Move may trigger its Beehive Apply/Receive interaction through collision. A treatment Line or hand-crafted herb cure can contain the resulting disease.

## Primitive Combat and Wounded States

Hint: Directional Apply/Receive interaction, Target Replacement, Lifetime, Weighted Ending Lines

Combat can be an authored interaction rather than a separate system. A reusable Sword can replace a Bear with a Wounded Bear, changing its behavior and threat while preserving the Sword. Give the wounded state finite Lifetime and weighted embedded Lines in `lifetime.lines`: one may produce rotten meat, another may recreate a healthy Bear. Each ending Line explicitly Removes the wounded state before creating its result. Separate Item states express the injury and recovery.

## Pollution and Reactive Production

Hint: Item Outcome, Move Outcome, Weighted Interval Lines, Distance Query, Available Condition

A heavy-industry producer can consume coal and raw ore, then emit an Air Pollution Item alongside its product. Give the pollution weighted Lines in `interval.lines`: a common drift uses Move to relocate the same cloud, while a rarer dispersal uses Remove on that exact cloud. Nearby farms can require pollution absence through their Line's Available Condition. This creates a reason to build a purifier whose Production-bound Line consumes nearby pollution, possibly requiring a filter or other supply.

## Waste Management

Hint: Item Outcomes, Interval, Item Termination, Line Inputs, Board Capacity

Production, animals, and accidents can leave physical waste on the Board: Serakki includes Bio-Waste, Waste, Toxic Waste, and Clutter. Even harmless debris occupies cells needed for work and new Items. For a small domestic example, a Beagle Puppy tearing a pillow periodically scatters Cotton Wool and Cotton Fabric, then uses an explicit Remove-and-create Lifetime response to return to its ordinary state. Give such byproducts a deliberate fate: collection, reuse as materials, processing in a dedicated building, or disposal. Waste can become a useful secondary supply chain; leaving it unmanaged makes space and cleanup part of the economic challenge.

## Escalating Hazards

Hint: Interval, Weighted Lines, Chance Roll, Item Outcome, Board Capacity

Give a hazard an interval Line that creates more of itself; weights or chance rolls make spreading uncertain. New copies can spread too, pressing the player to contain them before they fill the Board. Design the threat and its cleanup route together.

# Discovery

## Choosing a Graph Tool

Hint: graph_search, graph_connections, graph_operations, graph_path, graph_flow, graph_traverse, graph_batch, graph_schema_json

Start with `graph_search` to find titled node IDs by name or exact identity. Item search also matches descriptions and keywords/aliases. Use `graph_connections` for direct relationships, `graph_operations` to list/filter/count/group authored operations without a root node, and `graph_traverse` for a broader structural neighborhood. Traversal beyond one hop requires explicit nonempty edge kinds. Line operations expose optional `availableConditionUid` from their owner or candidate. Production-backed operations separately expose `visibleConditionUid`, Default and base duration from their consumer. Reaction-backed operations expose `reactionTitle`, `reactionConditionUid` and `trigger: "condition"`; their exact use combines the Reaction UID with the candidate Line UID and retains that candidate's authored weight, without timing or Default. Follow their `reaction-condition` reference to the exact Item-local trigger. Compact summaries distinguish the recipe's `lineUid` from its `consumer` and `executionUid`; operation references remain opaque and snapshot-bound. The `line-condition` edges retain the exact gate in `conditionField`; follow `condition-ruleset` and `rule-reference` to inspect Item queries. Graph does not evaluate these gates or invent direct Line-to-Item edges. Lifetime has no enable boolean filter or inline rules. Production Influences add `line-influence` reference edges with zero-based `influenceIndex`; pass the complete owner-qualified Influence node ID returned by discovery as `participant`, with `role: "reference"`, to find its uses. Follow `influence-condition` and `condition-ruleset` for requirements. Graph never determines Influence activity or effective duration.

Outcome sets and leaves may each bind one `available` Condition UID; omitted gates produce no Condition references. `outcome-set-condition` and `outcome-condition` keep these as separate reference occurrences under the owning Line or Apply/Receive interaction, including Lifetime reactions and chance-zero rolls. Compact metadata exposes `outcomeConditionField`; full operation hydration retains exact set/roll/outcome positions and gate values. Pass the complete owner-qualified Condition node ID returned by discovery as `participant`, with `role: "reference"`, to discover owners, then follow the Condition and its group or Rule-reference edges for Item queries. These references never become flow inputs or outputs, and no direct owner-to-Item relationship is invented from a shared query. Timer scheduling retains duration and embedded Line candidates, without inline rules.

`graph_path` follows structural relationships, potentially through a shared owner or backwards along a production edge. `graph_flow` instead binds each directed source/output step to the same operation and exposes its scoped rules, scheduling context and stochastic facts. Neither evaluates inventory, rule satisfaction, consumption state or gameplay feasibility. Disabled operations, zero-chance branches and missing references remain inspectable. A Move outcome moves an existing instance, so output participation does not by itself prove production.

Use `graph_batch` for 1–8 uniquely named focused queries on one immutable snapshot. Each entry is `{ id, query: { kind, ...focusedFields } }`; the focused tools omit `kind`. Results, errors and truncation are independent per entry; stale batch revision/snapshot pins reject the request before any query runs.

Read precise contracts selectively with `graph_schema_json({ pointer: "/semantics/flow" })`, replacing `flow` with `search`, `connections`, `operations`, `aggregation`, `participants`, `path`, `traverse`, `batch` or `hydration`. `/querySchema` supplies the query shapes; `/examples` supplies calls. A fragment omits its parent constraints: also read `/admission` and the complete relevant schema for full tool admission.

## Graph Counts, Continuation and Hydration

Pattern Item/Group cells appear as separate `rule-reference` occurrences with exact `dx`/`dy`, `boardLocal: true` and optional authored `group` in compact discovery. Repeated expected Items at different offsets remain distinct; Group selectors expand their concrete definition members without creating operations. These are expected neighbor references, never delivered material, production or an evaluated match. Literal `empty`/`occupied` expectations reference no Item. Read the owning Condition JSON for the complete Pattern. SQL retains each Pattern in `condition_nodes.json` and exact selector occurrences in `graph_edges.source_json`. Expand `json_each(json, '$.cells')` on Pattern nodes to count authored cells independently of membership expansion.

Hint: Cursor, revision, snapshotId, graph_operations_json, truncated, unknown, aggregate, seconds

Every graph result carries project, revision and snapshot identity. When `graph_connections` returns a cursor, use its text `Continue` call or pass `structuredContent.continue` directly to `callTool`. Both carry the original filters and the returned cursor, `revision` and `snapshotId`. For operation lists/groups and audits with a cursor, repeat the original query with those values. Changed filters, stale pins or expired session tokens fail; rediscover after expiry. Snapshot identity detects external changes even when revision stays equal. Paths and flows have no continuation.

No-match after interrupted exploration is `unknown`, never proof of absence. Even a successful result can omit alternatives: inspect truncation and reasons. Operation aggregation counts the whole filtered scope before paging groups; `limit` bounds groups, not the counted scope. Interrupted counts are explicit lower bounds, and partial ranked groups have no stable continuation; retry the original query with larger safety bounds. Time filters use authored seconds, not effective runtime or path duration.

Discovery returns compact facts and exact identities without authored configuration bodies. A nonempty `graph_operations` list offers a text `Read` call and the same call in `structuredContent.read` for direct use with `callTool`. Both carry the first listed operation’s ID, revision and snapshot ID. Counts, groups and empty lists omit the call. Pass selected opaque operation references unchanged to `graph_operations_json({ operationIds, revision, snapshotId })`; it hydrates 1–20 references, deduplicates repeated ones and reports missing ones. Never decode references into source positions. Use the hydrated operations for exact facts from the selected Graph snapshot. `items_json` separately reads complete Items from the current accepted publication and returns its authoring token.

Group selectors expand each authored material, Apply/Receive interaction target or Rule mention into concrete Item-definition participants. Edges retain `group` metadata and exact source provenance; an Apply/Receive interaction summary uses `targetGroup` instead of claiming one exact `target`. The operation and its output occurrences still count once. This describes accepted definition memberships, not runtime witnesses or consumption eligibility. SQL's `item_groups` and the selector columns on `line_inputs`/`interactions` expose the same distinction without multiplying authored rows.

## Auditing Authored Item Facts

Hint: graph_audit, dangling, no-producer, no-usage, no-behavior, source-only, reference-only

`graph_audit` answers structural questions with independent producer, usage, behavior, configuration-only, reference and space facts. It does not label design errors. Optional `itemUids` scopes audited Items, while relationships outside that scope still count. Disabled/zero-chance authored operations count; placement is independent of production, Move is behavior rather than production, and bare Lifetime/Interval configuration is not behavior. Read `graph_schema_json({ pointer: "/semantics/audit" })` for the exact audit definitions. List mode includes counts and up to three exact sample references per fact group; count mode omits rows. Interrupted scans report lower bounds, and frozen pages continue with the same audit/mode/UID set and returned pins.

## Finding Item Possibilities

Hint: Graph Paths, Placement/Production

Use graph discovery for broad questions such as where an Item can be found, what can be done with it, or how another Item can be obtained. Trace each possibility to its authored operation and distinguish placement, movement, and production: a bucket in a haunted castle chest is a possible find, a Carpenter's Line explains how to make one, and Move transports an existing instance. `role=output` includes Move participation and does not by itself identify a producer. Lead with the route that answers the user's intent, then mention relevant alternatives and conditions. A graph path alone does not prove runtime reachability.

## Reading Interaction Stories

Hint: Apply/Receive interaction, Outcome, Downstream Paths

For questions about Item interactions, start with Apply rules, then inspect the surrounding graph for participant effects, replacements, outcomes, and downstream paths. Use the graph tools to gather that context yourself and answer broad requests such as “Tell me Fawn's stories” in one coherent response, without asking the user for narrower queries. Preserve conditions and alternatives: an authored possibility is not an observed gameplay event.

# Weird Stuff (Intended)

## Spaces and Inventories

Hint: Space Outcome, Receive rule, Rules

Outcomes can choose weighted Space or Inventory destinations subject to Rules or material inputs. Since player and Item routes are independent, a dungeon can bar equipment, a black hole can admit Items but not players, or one portal can send each to a different Space. Use these primitives for mazes, searches, and puzzles.

# Serakki Tips

## Homeland Space

Hint: Space Outcome

Choose a named homeland Space as the initial global destination; point shared return routes to its definition UID.

## Order-driven Production

Hint: Production, Order Item, Line Inputs

Represent a product request as a physical Order Item. Require it alongside materials on a Line, then expose that recipe through Production—for example, a corn Order, water and seeds. The player starts the Production request; its queue and Autofill can wait for those physical inputs, and the accepted Job consumes the Order under ordinary material rules. An Interval cannot collect or buffer this recipe's materials.

Authored destinations select named Space UIDs and operation meaning. Exact runtime instance IDs are opaque strings returned by live reads; never invent numeric destinations.

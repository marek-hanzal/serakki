# What You Can Build

Combine buildings into production chains, then let players prepare resources by hand through Merges and construct buildings from blueprints or direct recipes. A direct recipe can reward discovery with lower costs or shorter waits if authored that way. Pollution, disease, and other environmental effects can disrupt production, while friendly and hostile creatures move through the same Board and react to it: a wolf may eat sheep, or a bear may threaten a hive. Players can fight those threats through authored Merges. These systems can interact in one economy rather than separate minigames.

## Design from principles, not examples

The gameplay examples in this guide show what the engine's primitives can express; they are not recipes to copy into another game. Extract the underlying pressure and player decision first, then find several ways those mechanics could serve the requested theme. Decide which problems belong in which Spaces, where Items and routes should start, and how production, movement, scarcity, and consequences connect. Choose concrete names, recipes, and layouts only after that design makes sense. Serakki's animals, mines, and buildings are examples of authored content, not required pieces or built-in systems.

For instance, a central objective could be represented by an Item with a finite Lifetime: the player must prepare the world before its expiry outcome changes it. A nonrenewable source could force a choice about which production branch gets its limited Units, whether to move supplies to another Space, and what remains possible after the source runs out. These illustrate time pressure and irreversible allocation, not a prescribed quest or resource system. Make the intended choices legible, account for Board capacity and return routes, and test whether the proposed paths actually work on the Editor Board rather than assuming an authored connection guarantees playability.

# MCP Authoring Workflow

- Start with `schema({ id, resolveDepth: 0 })` for concise fields, defaults and constraints. Use `schema_json` for exact JSON shapes.
- Add `pointer: "/properties/input/items"` to read only that part of the original schema before expansion. Pointer lookup does not follow `$ref`; fragments omit parent constraints. Read the original schema for complete admission rules.

Read the current project revision before editing, use focused Item, Line, and Template tools, and consult `schema_json` for exact write shapes. For Board authoring, find a Template with `template_collection`, inspect its map and free cells with `template_detail`, edit individual placements with `edit_template_cells`, and assign a starting Template with `set_start_space`. A stale revision requires a fresh read.

To inspect authored visuals, find exact Artwork UIDs with `artwork_collection`, then call `artwork_preview` for one image or `artwork_atlas` for up to nine images in input order. The atlas has at most three columns of 256 px transparent cells with visible outlines; set `showArtworkId` on any cell that needs its ID burned into the image. Both tools return a real PNG image block and a direct browser URL if your MCP client cannot show image content. Multiple atlas images can make the response large. The image URLs need no OAuth, contain no project ID, and always resolve against the project currently open in the Editor while the MCP listener runs. To add a ChatGPT-uploaded square image, call `artwork_import` with the host-provided top-level `file` object and the latest project `revision`. The tool downloads the temporary HTTPS URL, uses the ordinary Editor Artwork import (only square dimensions are checked; inputs are converted once to lossless AVIF, while AVIF filenames preserve their source bytes), and returns the new Artwork UID and project revision. Use that UID to assign the Artwork to an Item. To give imported or existing Artwork a meaningful title, call `rename_artwork({ artworkId, title, revision })` with its exact UID and the latest revision from `project` or `artwork_collection`. It trims whitespace, requires a non-empty title, and writes only resource metadata; image bytes, UID and references stay unchanged. Missing or non-Artwork resources and stale revisions fail without a write. The result returns the UID, saved title and new revision. This authoring write refreshes the Editor and resets an existing Board runtime. Other resource imports and Artwork image replacement/deletion remain Editor/CLI operations.

When a new game image is needed and you can use an image generator, generate it directly at the generator's native output resolution with a genuine transparent alpha channel. Keep that source resolution for import; the later Serapack build applies its own Artwork size limit. Verify the actual output has transparency, not a painted checkerboard or opaque background. If native alpha is unavailable, report the limitation rather than treating a painted or extracted background as equivalent. Do not search Google or the web for images to copy or download into the game: their rights are not under the project's control, and borrowed visuals undermine a coherent game style. If generation is unavailable, reuse a suitable project-owned image or ask for one the author has the rights to use; do not substitute a web find.

Use `board_command` to operate the ephemeral Editor Board. Before executing the batch, the tool automatically opens the Board page of the currently open project without resetting its runtime or changing mode; an already open Board is reused. You do not need to ask the user to open Board first. Unsaved drafts require the existing Save / Discard / Cancel decision in the Editor; the batch waits for that decision. Cancel, blocked or failed navigation, an already pending route transition, or a project that is no longer open returns an admission error and runs no steps. The tool does not open another project or automatically save/discard drafts. If a draft prompt is unanswered, execution remains pending until a decision, cancellation, or request timeout. Once Board is open, use the commands to: switch the visible Editor Board to Manual, apply a Template to an explicit Space, cheat one Item onto an exact free Space/x/y cell with `spawn_item`, enqueue one production request with `enqueue_line`, drop a live Item instance onto a Space/x/y cell with `move`, advance simulation time with `tick`, reset to the authored start state with `reset`, and request Board text, full Runtime data, or compact live instances in one ordered batch. Give every command a unique top-level `id`. Read successful data from `structuredContent.steps[].result`, narrowed by step `type`; failed/skipped steps contain `error`. Use `spawn_item.result.itemId` and `enqueue_line.result.requestId` directly for subsequent calls. Each result describes its exact step, before later commands change the runtime. Full runtime data is in the structured result; the Markdown log remains concise. Read `schema_json({id: "BoardCommandStepSchema"})` for exact result shapes. Request-level failures still have structuredContent: status failed, executionStatus not_started (no commands admitted) or unknown (execution settlement unconfirmed), empty steps, and failure with code, message, optional native requestId and cancellation state. Read BoardCommandRequestFailureSchema for that shape. Native requests time out after 120 seconds. cancellation requested only means cancel was sent; confirmed requires a renderer response after its operation stopped. Unknown execution may have committed effects, so do not blindly retry or assume the runtime mutation slot is free. Late renderer responses are recorded in diagnostics separately. `spawn_item` rejects an occupied, reserved, or out-of-bounds cell without moving or removing another Item. `enqueue_line` takes `ownerItemId` from a Runtime snapshot and optionally `lineUid` for one authored manual line; omit `lineUid` to use the owner's current Default line. It calls the same queue admission as a player click and reports the request ID plus current material and Autofill source coverage. This click does not advance time, run Autofill, or start a Job; follow it with `tick` to dispatch and inspect the Runtime afterward. An accepted request may wait when material is missing. `move` takes an instance ID from `spawn_item` or a Runtime snapshot and follows the player's drop rules: move into a free cell, merge or swap with an occupied cell, or reject an invalid drop. `screenshot` captures the visible Pixi Board canvas after rendering; the automatically opened Board page must remain visible during capture. It includes the Board viewport without Editor controls, accepts no crop coordinates, and returns a PNG image block plus a public download URL paired with the command ID. You may request up to four screenshots in a batch; each image can make the response large. The URL is available while the MCP listener runs and the same project remains open. Commands after `reset` use the fresh Board. A failed step stops the batch without undoing prior steps. Authoring writes through other MCP tools refresh the Board from the new project revision and reset its runtime; Manual mode stays selected. Full snapshots are not cropped, so requesting several can produce a very large response.

`remove_item` takes `data: { itemId }` with an exact live instance ID, including IDs returned by `spawn_item`, and requires Manual mode. It uses canonical cheat removal, returning the removed `itemId`, `itemUid` and `previousLocation` only after the runtime transition commits. Ordinary active or queued Jobs block removal; use `cancel_job` and `clear_queue` first. Queued or running terminal work is cancelled without running termination Lines. Buffered inputs return through ordinary placement, and owned Inventory Spaces and their contents are destroyed. Job-consumed and reserved material cannot be targeted. A missing identity or blocked input return fails the step without changing the runtime. Removal neither advances time, resets the Board nor changes authored project data.

For production, use read-only `line_status` with a live Board `ownerItemId` to distinguish active Jobs with captured work duration and remaining time, pending requests, and input coverage for a new start. It also shows evaluated manual lines, zero-based input indexes, queue capacity, and exact IDs. Missing material for another start does not mean an active Job lacks its committed inputs; a pending request has not committed material. Use focused `runtime_snapshot` when exact committed material identities are needed. The same read can be an ordered `line_status` step in `board_command`. `autofill_input` targets one `ownerItemId`, `lineUid`, and `inputIndex`: it schedules ordinary delivery without enqueueing a Job. `withdraw_input` returns one buffered material Item by default (`amount: "all"` returns all), and also clears pending requests for that line. `clear_queue` removes pending requests for the owner, optionally narrowed by `lineUid` or exact `requestId`; active Jobs stay. `cancel_job` requires an exact active `jobId` and its `ownerItemId`; committed consumed material is not refunded. These four mutations require Manual mode. Use a later `tick` and snapshot to observe delivery or Job progress.

Use `runtime_instances_json` for compact live identities, definition UIDs/titles, real locations, effective remaining Units, remaining Lifetime duration and termination state, without repeating Item definitions. Optional `itemIds`, `itemUid` and Board `space` filters intersect. `missingItemIds` lists requested identities absent from runtime; filtered-out existing identities are not missing. Space excludes held, delivery and terminal scopes. Null Units means no Units capability; null duration means no Lifetime schedule. A reached termination boundary may still retain the owner while work drains. Use an ordered `instances` batch step for the same projection between mutations.

Use the read-only `board_snapshot` and `runtime_snapshot` tools when no simulation action or ordered intermediate snapshot is needed. `board_snapshot` shows the current Space by default or a requested Space; it distinguishes an active Board, a Space defined in project references but not yet created, and an unknown Space. Its complete ASCII grid labels x/y axes and maps each symbol to an exact live item instance or delivery reservation. `runtime_snapshot` without arguments returns the complete canonical runtime, including every live Item and Job field. Pass a live instance `itemId` to inspect that Item's full state with its inputs, jobs, job materials, queued work, inbound deliveries, and owned Inventory Spaces. The `runtime` step in `board_command` also accepts `data.itemId` for this focused view. These outputs can be very large.

# Core Model

## Items

Hint: Item Definition, Runtime Instance, Item UI

An Item definition sets behavior and presentation; each placed copy is an independent instance. Its Units, Lifetime, Interval, Inventories, and production state are not shared with other copies.

Item `ui` changes presentation only. Use `default` when players should see all Lines, and check whether titles reveal spoilers or jokes. Use `simple` for compact details; it still shows the effective Default Line's title and required materials, plus facts such as remaining Units.

## Item Artwork

Hint: Artwork, Item State, Base and Overlay

An Item's `artwork.default` is its complete visual composition: one required base Artwork UID, optionally followed by one overlay Artwork UID, in back-to-front order. The Editor calls these **Base artwork** and **Overlay artwork**. When both are present, the renderer places the base toward the upper left and the overlay toward the lower right, with each occupying about three quarters of the artwork canvas. `artwork.scale` (0.25–1) scales the whole composition inside the tile; it does not change Board occupancy.

Use this composition to express authored Item states without generating a new image with the overlay baked in every time. Several Item definitions can reuse one base Artwork and choose different transparent overlays—for example, an empty container and variants holding different contents. Each definition selects its own fixed composition; a Merge target replacement or a lifecycle outcome producing a different Item can change what the player sees. The engine does **not** choose a new overlay automatically as Units, Lifetime, or production progress changes. Generate separate artwork only when the silhouette or visual state cannot be expressed clearly by the available base-and-overlay composition, and inspect the combined preview before committing to it.

## Spaces

Hint: Space, Board

Each Space is an isolated Board with its own contents. All Spaces continue simulating, including those the player is not currently viewing.

## Inventories

Hint: Item Instance, Space

An Inventory is a Space owned by one Item instance: two boxes never share contents. Each instance creates at most one room per Template UID, initialized on first use and preserved on later visits. Destroying the owner recursively destroys its Inventories and their contents. Nested or self-referential Inventories are allowed.

## Board Templates

Hint: Start Space, Template Outcome, Inventory, Board Capacity

A Board Template defines the size and Item layout used to create or remake a Space's Board. Assign Templates through `start.spaces`; the selected `start.currentSpace` needs one before Build. Other Spaces may use different Templates; unmapped ones start empty at the project's fallback size. Reusing a Template creates independent Items in each Space.

A Template outcome can replace a Board while the player is elsewhere. Replacement destroys that Space's Items and work, then creates fresh Items. Board area is a gameplay resource: leave cells for outputs, deliveries, returned inputs, and movement. A full Board can block an otherwise valid interaction; resizing with a Template can tighten or expand those possibilities.

# Operations

## Lines

Hint: Line Trigger, Default Line, Job Queue

An Item can own multiple Lines with separate inputs, runtime, rules, weight, and outcomes. Each Line has one `trigger`: `manual` accepts player requests, `clock-interval` joins selection at configured Interval pulses, and `item-termination` joins selection when finite Lifetime expires or Units deplete. Interval Lines need `interval.intervalMs`; termination Lines require `terminationCause: "expired"` for Lifetime or `"depleted"` for Units. These are separate weighted pools with one shared execution path. Only manual Lines can be `default`, at most one per Item. Visibility controls what players see; availability rules control what can run.

For visible Lines on a `default` UI Item, actively choose fitting Artwork for `line.artwork` instead of leaving this optional field empty by default. It gives the Line a visual backdrop in Item Detail and makes its production row look substantially better in the game.

Mark a manual Line `default` only when direct Board activation is intentional, such as an Item's sole or main action.

Manual requests can wait for missing materials and Autofill; no Units are spent until a Job starts. `maxQueueSize` includes the active Job and pending requests across all Lines. A Interval pulse with missing inputs is skipped, without a waiting request. On lifetime expiry or depletion, `loose-kill` lets accepted work finish before removal; `kill-switch` cancels it. Other removal, including Merge consumption, does not run a termination Line.

Use `consume` for ingredients: completion or abort destroys them without triggering terminal Lines. Use `reserve` for tools: the same instance returns near the producer, so leave a free cell or completion waits.

## Merges

Hint: Space Merge, Source Action, Target Effect

An explicit Merge belongs to the dragged source: `use` keeps it without spending Units, `consume` destroys it, and `spend` removes one Unit. The target effect independently keeps, removes, replaces, or spends one Unit from the receiver. A surviving source is placed near the target; `use` preserves its identity, timers, remaining Units, Default selection, stored inputs, and outbound deliveries. Active or queued production blocks `use`. Merge direction is not inferred in reverse.

Use that direction deliberately for puzzles or humor: dragging a Key onto a Door can unlock it, while dragging the Door onto the Key does nothing unless the Door owns a separate matching Merge.

A receiver-owned Space Merge transports any dragged Item to a Space or its Inventory, unless the source has a matching explicit Merge. Transport does not move the player; `space: "previous"` rejects the drop when no previous Space exists.

## Outcomes

Hint: Item Outcome, Move Outcome, Space Outcome, Template Outcome, Roll Order

Line and Merge Outcomes create Items, move their existing owner, navigate the player to a numbered Space, Previous Space, or Inventory, or apply a Template. Line outputs and spatial rules use the owner's physical origin. Merge outputs and spatial rules use the receiving target's captured Board location, including after its removal or replacement: a saw dragged onto a tree emits wood around the tree, not around the saw's previous cell. Merge outcome ownership stays with the dragged source (or receiver for Space transport), so Move and Inventory still act on that owner. Item outputs without `space` remain in the origin Space even after navigation; an explicit Item `space` (0–9999) places on that Board around its center without navigating, retaining origin-based rules and ordinary pending/discard policies; a Template outcome without `space` also targets that origin.

Move chooses a random eligible cell at its authored Chebyshev distance within the same Board. An empty cell relocates the same Item instance without resetting its state. An occupied cell is eligible when the moving Item owns a matching explicit Merge or the receiver owns a Space Merge; the source-owned match takes precedence. Landing there runs that Merge with the mover as source, so receiver-owned transport can carry the existing instance to another Space or Inventory. Without an eligible cell, Move does nothing.

One available weighted set is chosen; if none qualifies, nothing is emitted. Its guaranteed and chance rolls resolve in authored order. One chance check gates its entire roll, and outcome Rules may discard results without rerolling. Order matters: a Template reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Rules

Hint: Item Query, Enable/Disable, Line Selection

Rules test Item queries with `exists`, exact `count`, or inclusive `range`. A count range requires at least one of optional `min` and `max`; an omitted bound is unbounded (`min: 2` means ≥2, `max: 10` means ≤10). Both bounds must be nonnegative integers, with `max >= min` when both are present. Input and outcome quantities still require both positive bounds. Query distances use Chebyshev steps (diagonals count) within the owner's Space: `self` is its cell, `close` one step, `near-close` one or two, `near` exactly two, and `far` any positive distance. Use `enable` to admit conditional behavior and `disable` to veto it; Line Rules can also change visibility or runtime, Lifetime Rules may pause its timer, and outcome Rules gate sets or results. Serakki's sheep adds a weighted `Disease Exposure` interval Line only when Disease is nearby; Forester Lines require a nearby Forest. Eligibility does not guarantee selection or successful production.

Item definitions have no global instance cap. To limit a building's creation, gate its production Line with an `exists` or `count` query over the intended Board distance. The limit applies to that query's scope, not globally across Spaces.

## Units

Hint: Item Units, Units Input, Merge Spend, Item Termination

`units.amount` is finite supply per Item instance; outcome `quantity` creates separate instances. Lines author whole-Item delivery (`materials`: consume or reserve) and Unit payment (`units`: spend from owner `self` or queried Board `target`) as **separate inputs**, each with its own query and distance. Every Units input explicitly needs `units.cost` and `units.from`; there is no payment default. A self Units input uses the owner's UID and `distance: "self"` (bound on save); do not embed Unit cost in `materials`. A recipe can consume Wood and spend one owner Unit, while a Lumber camp can spend a nearby Tree Unit without consuming the Tree. Merge `spend` removes one Unit from source or target. Zero triggers termination; Serakki's Tree then produces a seed.

## Lifetime and Interval

Hint: Interval, Lifetime

`interval.intervalMs` pulses select eligible `clock-interval` Lines by weight; `lifetime.durationMs` gives an Item a finite lifetime. Lifetime may pause through its own `enable` and rules; Interval always advances, while each interval line controls its own availability. Time continues even when the Item is stored or its Space is not visible, but interval pulses outside the Board cannot start production or queue catch-up work. Lifetime expiry uses the shared termination behavior under Lines; Units depletion can trigger it without Lifetime configured.

# Authoring Patterns

## Navigation and Portals

Hint: Space Outcome, Space Merge, Inventory Destination, Template Outcome

Player navigation and Item transport are independent; a Template outcome creates or resets a Board but never navigates.

- **Both:** Give the portal Line a Space outcome and its Item a receiver-owned Space Merge. Point both at the same numbered Space or Inventory Template UID. A Template reset in the transporting Merge would erase the moved Item.
- **Player only:** Keep the Space outcome and omit receiver-owned Space Merge. The portal provides no general dragged-Item transport, as useful for equipment-restricted dungeons.
- **Split route:** Deliberately give player and Items different destinations for a puzzle. Configure each return route separately.

## Wandering Through Portals

Hint: Move Outcome, Interval, Space Merge, Inventory Destination, Item States

A creature can cross Spaces without a scripted spawn: let its interval Move land on a portal whose Space Merge transports it. The same instance can return through another portal. A Ghost may bump into a haunted castle's exit Door and emerge outside; give the castle entrance a Space Merge back to its numbered interior or instance-owned Inventory. Movement distance and Board layout determine whether the Ghost can reach each portal, but Move does not guarantee when it will.

An Unlocked Door can let both player and Ghost leave; a Locked Door variant can omit Item transport. Let the player use an ordinary exit Line or spend a Key to lock the Door before leaving. If they leave it unlocked, the Ghost may follow later. Provide an unlock route if return access matters.

## Gateways and Changing Worlds

Hint: Weighted Outcome Sets, Template Outcome, Space Outcome, Random Item Placement

A Gateway can offer portals to farms, mines, shops, or tents. For a variable farm, give its portal Line weighted outcomes that apply one of several Templates to the farm's numbered Space, then navigate the player there. Chests or starter Items can scatter random supplies, creating a world that feels generated anew. One roll can reset several numbered Spaces, even the whole addressed world; plan return routes and anything that must survive those resets.

## Containers and Inventories

Hint: Inventory and Previous Space outcomes, Space Merge, Board Template, Move Outcome

1. Give the container a Line with a Space outcome targeting Inventory and a Template; this opens its own room.
2. Put an exit Item in that Template with a `space: "previous"` Line outcome to return the player.
3. Give the container a receiver-owned Space Merge targeting Inventory with the same Template, so dragged Items enter that room.
4. Give the exit Item a receiver-owned Space Merge to Previous Space, so dragged Items can leave. Without previous navigation, player return does nothing and Item transport rejects the drop.

A Caravan or mischievous Chest can wander with interval Move while its instance keeps the same Inventory and contents. A collision Merge that destroys the owner also destroys its Inventory recursively.

## Rooms, Dungeons, and Minigames

Hint: Board Template, Space Outcome, Merge, Lifetime

Build a dungeon from addressed Spaces with distinct Templates, sizes, puzzles, and portals. It need not be an Inventory: fixed addresses allow revisits. Since `Previous Space` remembers only the last navigation, a multi-Space dungeon's final exit needs the outside world's fixed address; give dragged Items a Space Merge there if they should leave too.

For a key puzzle, route the player through a portal Line while its Space Merge sends the dragged Key elsewhere. Provide paths for them to reunite at a Chest opened by directional Merge. If its loot is in an Inventory, give that room an exit for both player and Items as described under Containers and Inventories.

A Chest or loot-carrying creature can wander with Move, turning a fixed puzzle into an interception problem; its Inventory stays with that instance.

For a timed room, give an Item finite Lifetime and an `item-termination` Line whose Template outcome replaces the room. A collapse removes contents and exits but does not move the player. Provide an escape route unless loading an earlier save is intentional; the game has no dedicated hard Game Over and keeps autosave, manual save, and older checkpoints.

## Timed World Transitions

Hint: Lifetime, Item Termination, Rules, Template Outcome

For dawn or a timed ending, place a Moon Item with finite Lifetime beside a success marker such as a Lit Beacon. Give it mutually exclusive `item-termination` Lines: enable the good result when the marker exists, and disable the bad result under that condition. Their Template outcomes can remake the chosen Space into dawn or disaster. Without exclusive Rules, weights choose the ending by chance.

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

Hint: Item Outcome, Move Outcome, Weighted clock-interval Lines, Units Input, Distance Query, Runtime Rule, Disable Rule

A heavy-industry producer can consume coal and raw ore, then emit an Air Pollution Item alongside its product. Give the pollution one Unit and weighted interval Lines: a common drift uses Move to relocate the same cloud; a rarer dispersal spends its Unit without replacement. Nearby farms can query for pollution and either slow their production with a runtime Rule or disable it entirely. This creates a reason to build a purifier whose Line consumes nearby pollution, possibly requiring a filter or other supply.

## Waste Management

Hint: Item Outcomes, Interval, Item Termination, Line Inputs, Board Capacity

Production, animals, and accidents can leave physical waste on the Board: Serakki includes Bio-Waste, Waste, Toxic Waste, and Clutter. Even harmless debris occupies cells needed for work and new Items. For a small domestic example, a Beagle Puppy tearing a pillow periodically scatters Cotton Wool and Cotton Fabric, then returns to its ordinary state when its lifetime ends. Give such byproducts a deliberate fate: collection, reuse as materials, processing in a dedicated building, or disposal. Waste can become a useful secondary supply chain; leaving it unmanaged makes space and cleanup part of the economic challenge.

## Escalating Hazards

Hint: Interval, Weighted Lines, Chance Roll, Item Outcome, Board Capacity

Give a hazard an interval Line that creates more of itself; weights or chance rolls make spreading uncertain. New copies can spread too, pressing the player to contain them before they fill the Board. Design the threat and its cleanup route together.

# Discovery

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

Reserve Space 0 as the homeland by convention, giving authored routes a simple return destination.

## Order-driven Production

Hint: clock-interval, Order Item, Line Inputs

Represent a product request as a physical Order Item. Require it alongside materials on a `clock-interval` Line—for example, a corn Order, water, and seeds. Gate production on the Line. When inputs exist, the Job claims and consumes the Order; otherwise that pulse leaves no queued request and the next pulse tries again. This controls automation without a complex queue UI.

Authored numeric Spaces are 0–9999. Item-owned Inventories allocate runtime addresses 20000–29999, disjoint from authored destinations; these addresses must not be authored as numeric outcome, transport or initial destinations.

# Core Model

## World time

Hint: time day night dawn dusk noon midnight start clock Time Outcome set time HH:mm

`start.time` nastavuje nový svět v herních minutách (720 = 12:00, 0 = půlnoc); save obnovuje přesný Runtime `time`. Tick posouvá společný čas všech Spaces: cyklus trvá 64 minut simulace, pauza jej zastaví a Speed up zrychlí. Time-fact Rule povinně vybírá Atmosféru a čte její vlastní cyklus vůči pinned hernímu času; neodvozuje fázi z místního Space. Day začíná jejím Dawn, Night jejím Dusk; fáze mají její start/duration. Off/Fixed vrátí false před NOT. Samostatný time range používá přímo herní hodiny. Časové a světelné Conditions čtou snapshot své operace.

Time Outcome `{ "type": "time", "time": 360, "enable": "<local true Condition UID>", "disable": "<local false Condition UID>" }` nastaví svět na 06:00 bez cheat/dev režimu. Hodnota jsou absolutní herní minuty `[0,1440)` s přesností 0.0001, nikoli délka. Použij běžný Line authoring přes `edit_item` nebo focused Line nástroje; funguje v Production, Interval, Lifetime, Reactions i obou Apply/Receive větvích. Tick nejprve přičte kvantum 0.0375 a potom aplikuje operace: poslední Time assignment vyhraje i při nastavení původní hodnoty. Conditions jedné operace zůstávají pinned, další operace a další Reaction wave uvidí úspěšný výsledek; Counter Influences čtou společný post-Reaction snapshot. Časový skok neposouvá práci, delivery, timery ani Atmosphere transition elapsed a nemění playback. Běžný save uchová Runtime `time`. Graph zachová hodnotu v operaci a umožňuje `outcomeType: "time"` bez fiktivní entity; SQL ji má v `outcomes.game_time`.

## Items

Hint: Item Definition, Runtime Instance, Item UI

An Item definition sets behavior and presentation; each placed copy is an independent instance. Its Lifetime, Interval, Inventories, and production state are not shared with other copies.

Every Item explicitly authors independent `ui` and `trigger`. UI is `detail` (information), `reaction` (Reactions and engine-projected requirements/state), `simple-production` (visible effective Default Production) or `production` (all visible Production uses). Detail and Reaction expose no Production controls; neither setting gates gameplay. Simple Production preserves its existing named action and input composition. A missing/hidden Default has no substitute action.

Trigger `open` opens the selected UI, including modifier/middle clicks. Trigger `default-production` uses ordinary effective-Default enqueue; Ctrl-click fills that queue. Absent/hidden Default, full queue or expected unavailable admission opens the selected UI. Accepted queue work waiting for material/Autofill is success and never falls back. References always open UI without running Production. An exact-instance revision guard protects admission and delayed fallback. Missing authored Default warns for Simple Production UI or Default Production trigger, but does not invalidate the Item. Full Production UI with Open needs no Default. Trigger/UI do not mute SFX or change Reactions, timers, Conditions or Apply/Receive.

Item `progress: "hidden" | "default"` controls only the progress indicator on the Board. Every stored Item requires this field; new Items start at `"default"`. `"hidden"` suppresses Board progress, independently of `ui`. Item Detail progress and timers remain visible under their ordinary rules. Studio, `create_item`, `edit_item` and `edit_items` author the same root field.

## Item Lighting

Item `lighting` is independent of Artwork. Omission means a passive shadow caster. To emit light, set `lighting: { shadow: true, shadowOffset: { x: 0, y: 0 }, occlusionColor: "#241B30", source: { color: "#FFF0C8", intensity: 0.7, saturation: 1, radius: 5, itemTint: { color: "#FFF0C8", strength: 1.6 } } }`. Set `shadow: false` to stop this Item casting shadows; it can still receive and emit light. `shadowOffset` and `occlusionColor` are required when lighting is authored. The latter sets a multiplicative color for the soft contact outline under the picture, independent of directional casting; white turns this outline off. Its dense core, soft edge and upward fade darken the already-lit ground without ever brightening it, so it disappears on black ground. The offset shifts all upright image shadows in percent of one full tile: `{ x: 0, y: 0 }` follows the original picture; positive X moves right, positive Y down. Negative values move left/up. It does not move the Item image, and all light directions are calculated from the Item center plus this offset. The full image shadow moves away from each source by at most 0.20 cells. Directly overhead it remains aligned and slightly larger, without rotating. Each whole silhouette stays full-strength for sources within one cell, transitioning smoothly to fainter between one and five cells. Each shared image mask has its penumbra baked once; sources reuse it without per-source blur passes. For each source, shadows max-merge without blocking that source twice. The mask affects only its light; other lights and ambient can fill its shadows. Source strength, radius and falloff set the visible contribution. There is no directional gradient. Required `itemTint` colors and boosts nearby other Item artwork with distance falloff. It has a hex `color` and `strength` 0–4; values above 1 boost artwork without adding physical shadow fill. Material `emissive` owns the emitter’s visible surface brightness independently of its light source. Atmosphere `shadowCapacity` only fades local shadows as competing ambient and other lights fill them; optional Sun/Moon bodies remove atmospheric ground light only, so local lamps fill them without being darkened twice. In Cycle they move along an arc and crossfade at dawn/dusk. Source intensity is intrinsic (0–64) and does not change between environments. Studio presets use power 5 for Fire, 2.4 for Campfire, 0.18 for Candle and 4 for Torch. Increase source power for stronger illumination; artwork response is not physical emission. Display energy is bounded before multiplying artwork, preserving its shading. Required source `saturation` (0–2) blends with atmospheric saturation by incident linear luminance: 0 desaturates nearby surfaces, 1 restores original color richness, and 2 makes them more vivid. The effect fades with the light, without changing physical RGB, energy or shadow fill. Source colors decode into linear light before accumulation, preserving their warmth through display encoding. Radius is a positive circular distance in Board cells where contribution fades to zero, with softened inverse-square falloff and a smooth finite boundary inside. Material `emissive` and its `bloom` control visible surface emission and halo independently; neither contributes a logical light source. `edit_item` replaces the whole lighting field; patch `lighting: null` clears it back to a passive caster.

Atmosphere Background is independent of Board/Item illumination and remains available in Off/Fixed. Cycle uses the existing six phase appearances and timing. Each appearance selects visibility, color, optional Material, scale and `bloom` (0–4), which multiplies only existing Material optical halos; 1 preserves them and direct Emissive/Glow remain independent. Optional `lighting.backgroundPeriod` (0–240 game hours per repeat) is shared by every phase: 0 stops drift, 24 moves one tile right per day, 12 twice as fast, 48 half as fast. Pause and Speed up follow accepted simulation progression, including natural midnight. Camera parallax remains active at 0. Load/re-entry starts decorative offsets from current time without saved cloud history. Explicit Time assignments in Studio and gameplay immediately change canonical time and share a roughly 300 ms complete environment handoff, including texture position. A rapid second assignment immediately starts from the currently displayed blend; ordinary clock receipts do not restart the handoff. Static thumbnail/PNG rendering settles its requested frame before capture. `atmosphere_read` text lists Period and phase Bloom; typed writes use the same canonical schemas.

Atmosphere `boardOcclusionColor` authors Board AO: directly on Off, inside Fixed’s frame, or in each Cycle frame. White/omission disables it. This is the existing Item-style multiplicative contact shadow of the actual Board silhouette and its mask holes, below the Board and outside world Bloom. It follows the same environment phase/command/time-assignment owner and never adds Engine light or affects placement. Studio exposes the standard Board AO color field; `atmosphere_read` text reports each authored phase value.

## Item Artwork

Hint: Artwork, Material, Item State, Scale

An Item's `artwork.materialUid` is its base Material, shown as **Appearance** in Studio. Optional ordered **Variants**, stored as `artwork.alternatives: { conditionUid, materialUid }[]`, use the same Item's Conditions for each exact live instance; first active wins, otherwise the base Material. Static references use the base Material. Board and live Detail share committed selection. This changes only presentation, including emission/Glow; identity, Counters, Jobs, Production, Inventory and physical lighting stay owned by the same Item. Production uses its own Conditions independently. That Material owns its base Artwork and optional surface, emission and Glow maps. `artwork.scale` (0.25–1) scales the image canvas inside the tile without changing Board occupancy.

An Apply/Receive replacement or lifecycle Outcome producing a different Item can also change what the player sees. Lifetime and Production progress do not automatically select a Variant; author a supported Condition for each visual state. Create standalone Artwork for each distinct visual state and inspect its Material preview before assigning it.

## Spaces

Hint: Space, Board

Each Space definition owns dimensions and a disabled-cell `mask`; empty mask enables the full rectangle. Every instance shares that geometry while retaining independent contents. Disabled cells cannot hold Items or delivery-origin reservations and cannot be movement, transport or production destinations. They are receiving-surface holes, not walls or pathfinding obstacles along the current hop animation. Each Space instance is an isolated Board with its own contents. All Spaces continue simulating, including those the player is not currently viewing.

## Inventories

Hint: Item Instance, Space

An Inventory is a Space owned by one Item instance: two boxes never share contents. Each instance creates at most one room per Space UID, initialized on first use and preserved on later visits. Destroying the owner recursively destroys its Inventories and their contents. Nested or self-referential Inventories are allowed.

## Space Line behavior

Hint: Space Reactions Interval Lifetime Origin Inputs

A Space owns its own `lines`, `conditions`, `reactions`, `interval` and `lifetime`. Every initialized global or Inventory instance runs independent saved timer/Reaction state, including offscreen; re-entry adds no consumer. Reset replaces that exact execution generation, and Inventory destruction discards it. Lifetime is one countdown-to-attempt, never implicit room removal. Interval skips unavailable or blocked pulses; Reactions retain their normal waiting policy and share the Item/Space wave budget.

Space material inputs select direct Board candidates and query Counter inputs pay one exact Item instance through ordinary immediate atomic planning. Item timers share this immediate input policy and additionally support exact Self Counter costs. Space has no Self Item, own Counters or implied Inventory owner. Use Item Drop with `subject: "item"`, queried Counter operations, global/Previous navigation, Space reset, Time, Playlist and Lock for the current weighted pool. Self Drop, Move, Remove, Replace, Counter Self and Inventory destinations reject canonical admission.

`origin: { x, y }` is one common spatial reference for this Space definition. Omission selects `floor(width/2), floor(height/2)` from the executing instance's active geometry. Active consumers require an enabled cell; a masked center needs an explicit enabled origin. Origin occupies nothing, selects no implicit Item and never falls back to another cell. Ordinary output placement keeps its own search policy.

## Board Spaces

Hint: Start Space, Space Outcome, Inventory, Board Capacity

A Space definition owns its UID, title, dimensions, starting Items and required Atmosphere. It has no global/Inventory mode. `start.currentSpaceUid` selects the initial global instance and must occur in `start.initialSpaceUids`, the explicit list initialized at game start. Other global instances initialize on first successful use; Inventories initialize lazily per exact owning Item and Space UID. Every existing instance simulates, whether global or Inventory and whether visible or unseen. Re-entry preserves state; only explicit Reset Space rebuilds an instance. Invalid definitions or stale instances reject domain admission; there is no undefined-room fallback.

A Reset Space outcome can replace an instance's Board while the player is elsewhere. Replacement destroys that instance's Items and work, then creates fresh Items without navigating. Board area is a gameplay resource: leave cells for outputs, deliveries, returned inputs, and movement. A full Board can block an otherwise valid interaction; rebuilding from another Space definition can tighten or expand those possibilities.

# Operations

## Lines

Hint: Line Definition, Production Binding, Default Production, Job Queue

An Item owns standalone Lines with a name, description, availability Conditions, inputs and Outcomes. A definition has no duration, Default, Artwork, player interface, visibility or Influences. Optional `production: { maxQueueSize, lines }` supplies manual uses: each row has its own immutable `uid`, local `lineUid`, `runtimeMs`, Default, Artwork, visibility, interface and Influences. Several uses can share one definition. Interval and Lifetime instead reference local Lines through `{ lineUid, weight }` pairs, with each weight owned by that consumer; those references add no work duration or Production settings.

An optional Reaction binds an Item-local Condition to a weighted pool of local Lines: `{ uid, title, conditionUid, lines: [{ lineUid, weight }] }`. For example, a lever can watch for a nearby marker and choose an eligible Line that changes the room. A true Condition opens an armed activation. It waits until one chosen Line succeeds or returns no-op; missing inputs or a blocked Outcome leave it pending for a later fixed step. False cancels/rearms it, while a completed activation does not repeat merely because the Condition stays true. The pool must contain at least one Line, with each local Line listed once. Candidates can consume direct Board materials, check Reserve presence or pay a Counter, with no Job or delivery. Fresh instances start armed; saved activation state resumes without dispatch during load. Two Reactions sharing Lines still have separate immutable UIDs and activation state.

For visible Production rows on a `default` UI Item, choose fitting Artwork for the row's `artwork` field. It gives that Production use a visual backdrop in Item Detail. The shared Line definition has no Artwork.

Production `ui` is independent of Item `ui`. Default shows inputs; Simple hides that panel while retaining all requirements and normal work controls. The definition supplies its title, description, inputs and Outcomes; the Production row supplies Artwork.

Mark a Production row Default when it is the intended engine selection. The Default Production trigger follows that effective selection. At most one row is authored Default; a standalone Line has no Default flag.

Only Production owns Jobs, queued requests, material buffers and Autofill deliveries. Its requests can wait for missing materials, and `production.maxQueueSize` counts active and pending work across the owner. A zero-duration Production still uses normal dispatch and settlement. Timer consumers instead select input-ready Lines and pay their immediate inputs atomically with Outcomes. An unavailable or blocked Interval attempt consumes that pulse; it never creates a waiting request, Job, buffer or delivery. Lifetime fires once at positive-to-zero and does not remove its owner or retry at zero. Explicit Outcomes decide what that reaction changes.

Order is `{ type: "order", target: { type: "query", query: { selector: { type: "item", itemUid: targetItemUid }, distance: "near-close" } }, productionUid, enable, disable }`, or `target: { type: "self" }` for the actual Item subject. Choose an exact Production UID from that target's `production.lines`; several uses may share one Line with distinct durations/settings. Groups, bare Line UIDs, timer/Reaction uses and Default selection cannot address this action. Self belongs to the actual Apply/Receive participant, not the author; every possible subject must own the selected Production. Space Lines support query Order but have no Self Item.

One Order tries current physical candidates in reach from the captured physical origin, nearest first with deterministic ties, and uses ordinary player enqueue admission on each. An expected rejection such as full capacity, unavailable Conditions or unaffordable Counter tries the next candidate. The first acceptance appends exactly one ordinary intent; nobody accepting blocks the whole owning attempt. Missing Material supply remains queueable, Autofill and Jobs follow normal Production lifecycle, Counter affordability is checked at enqueue and payment happens only at start. A Reaction can consume its order ticket and enqueue atomically; a later blocked sibling also rolls both back. Waiting Reactions retry against current Runtime. There is no priority, queue fill, recursive Tick, extra queue pass or completion wait. Invalid references and engine errors are errors, never silently skipped candidates. Graph `order-outcome` is an exact command reference, not an Item-producing relationship.

Use `consume` for ingredients: completion or abort destroys them without automatically firing their Lifetime reactions. Use `reserve` for tools: the same instance returns near the producer, so leave a free cell or completion waits.

## Apply / Receive

Hint: Apply, Receive, Item, Group, Any, Dragged Item, Target Item, weighted Lines, Drop Self

Item `interactions` contains ordered `{ uid, on: "apply" | "receive", selector, dragged?, receiver? }` rules. Apply belongs to the dragged Item and selects the target; Receive belongs to the target and selects the incoming Item. Both use the same explicit Item / Group / Any selector. First matching Apply precedes first matching Receive; **Apply Any shadows all Receive rules**. Multiple rules in either direction retain authored order. A selected rejection never tries another rule, direction or Swap; no match keeps caller policy.

Both pools belong to the Apply/Receive author. Dragged Self is the incoming Item; Target Self is the receiver. Conditions/RuleSets remain local to the author, but Self Counter UIDs resolve on each actual participant definition. Canonical validation checks every consuming use and every Group member. Each branch's Condition origin is its own captured physical cell. Both observe one pinned world; placement separately anchors at the captured Target location.

An absent branch succeeds neutrally; a configured branch without a ready Line rejects. In fixed owner-first order (Apply: Dragged then Target; Receive: Target then Dragged), ordinary immediate-Line readiness and weighted selection claim complete disjoint input plans. The other branch sees those claims; there is no backtracking or reroll. All Counter costs are paid before Material cleanup, then Outcomes apply in that same order. Reserve checks presence; Consume removes selected identities. Chance with no results can be paid success. Both branches, placement, cleanup, facts and validation commit atomically, with no Job, delivery or waiting activation. Destruction or definition replacement of a mandatory later Self rejects the whole attempt.

Apply/Receive has no hidden Keep/Use/Consume or target mutation. Put Remove, Replace, Move or Drop in the relevant Line. For tool use, leave Dragged unconfigured unless explicit Self relocation is needed; Apply always runs Dragged before Target. For source consumption, run Dragged Remove first. Without an explicit move, surviving identities stay in their original cells. Drop Self preserves identity and state; receiver transport is an incoming-branch Drop Self with an explicit global, previous or receiver-owned Inventory destination. Transport does not navigate the player.

## Outcomes

Hint: Item Outcome, Move Outcome, Space Outcome, Reset Space Outcome, Roll Order

Item Line Outcomes operate on exact Self. Space Lines have no Item Self. Item Drop (`type: "item", subject: "item", itemUid, quantity, placement`) creates new identities; Self Drop (`type: "item", subject: "self", placement`) relocates exactly one existing identity with all state and no quantity. `placement` is drop or random; random chooses an enabled origin, including occupied cells, then nearest empty placement. Both use optional `destination`: omitted for placement anchor, `{ type: "space", spaceUid }`, `"previous"`, or `{ type: "inventory", spaceUid, owner: "self" | "interaction-target" }`. `interaction-target` requires Apply/Receive; Self cannot enter its own Inventory. Missing destination/history or capacity rejects the attempt. Production and Reaction support Self Drop too.

Conditions retain the branch's own origin; Apply/Receive placement uses captured Target, while ordinary consumers use their own origin. Positioned Item Drop requires a global destination and `placement: "drop"`; first place the complete quantity, then check only the addressed cell for a source rule or receiver binding. No match retains placement; selected rejection rolls back. There is no Swap or neighbor search. Replace (`type: "replace", itemUid, enable, disable`) removes exact Board Self through ordinary cancellation and ownership cleanup, then creates a fresh independent identity at its released cell before unused materials return. Nothing transfers, including Counters, schedules, sequences, Default or Inventory rooms. Exact placement and every ordinary return must fit, otherwise the whole attempt rolls back. Later Self operations, including Self Order and Self-owned Inventory operations, keep the retired original ID and do nothing; Query and captured targets never follow the successor. Drop and other Outcomes continue from their captured origin.

Move (`{ type: "move", target?, enable, disable }`) advances actual Self. A missing target wanders among legal neighbors, while an Item/Group/Any target approaches the nearest reachable matching Board instance in the exact Space. Each invocation makes at most one neighboring step/contact; diagonal side cells must both be free. Occupancy, delivery leases, holes and masks apply. A contact uses one ordinary Apply/Receive with source-owned priority, without alternate retries. No legal route or rejected contact blocks the complete attempt. A held Self blocks before randomness. Retired exact Self is a no-op. Movement Conditions belong to the calling Line, Outcome set and Move Outcome. Each Move uses its own authored Destination/Target. A separate Lock Outcome keeps a weighted pool’s selected Line until its local unlock Condition passes; it is supported on Item and Space pools, with no Production use. No concrete runtime target or route is saved. See [movement](../../studio/movement.md).

One available weighted set is chosen; if none qualifies, nothing is emitted. Its guaranteed and chance rolls resolve in authored order. One chance check gates its entire roll, and Outcome Conditions may discard results without rerolling. Order matters: a Space reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Explicit removal

Hint: Remove Outcome, Exact Owner, Lifetime

`RemoveOutcomeSchema` is `{ type: 'remove', enable: alwaysConditionUid, disable: neverConditionUid }`. It removes the operation's captured exact owner, with no selector, target Item UID or quantity. A Line attached to a Campfire can explicitly remove that Campfire; it cannot use this Outcome to select some other nearby Item.

Lifetime reaching zero is an event, not implicit removal. If an Item should disappear at that point, author Remove in its ending Line. Without it, the owner can remain with its other capabilities. An earlier transformation never retargets a later Remove to a newly created replacement.

## Rules

Hint: Item Query, Enable/Disable, Line Selection

The editor offers Item exists, Exact item count and Item count range. All three write the canonical `range` Rule: Exists is `min: 1` without a maximum, exact count has equal `min`/`max`, and a general range has either or both bounds. A count range requires at least one of optional `min` and `max`; an omitted bound is unbounded (`min: 2` means ≥2, `max: 10` means ≤10). Both bounds must be nonnegative integers, with `max >= min` when both are present. Material input `quantity` is one exact positive integer; Item outcome quantities require both positive bounds. Board query distances use Chebyshev steps (diagonals count) within the owner's Space: `any` includes the whole Space and its own cell, `self` is its cell, `close` one step, `near-close` one or two, `near` exactly two, and `far` any positive distance excluding Self. Rule-only `ConditionQuerySchema` additionally accepts `distance: "spaces"`, displayed as Spaces: all matching live identities across every Space, including item-owned Inventories and the querying item. Material inputs use Board-only `QuerySchema` and reject `spaces`; Move distances remain Board-local.

Conditions count each matching live identity once at its physical origin, including Input, Job-consumed and reserved material through its owner (also nested ownership); deliveries retain their canonical Board origin. Moving material into a building does not make it cease to exist. Use `spaces` to check possession across normal movement/storage. Use `any` when local presence must survive Autofill into the querying building; `far` excludes that building’s cell. Material Autofill still selects only direct Board Items; Autofill always excludes its own runtime identity and never takes another producer’s held material.

An ordinary Query selects one exact Item or one named Group: `{ selector: { type: 'group', group: 'Colored Orbs' }, distance: 'near-close' }` matches runtime identities whose definitions contain that exact group name. Every identity counts once. Membership changes neither the physical population rules, direct-Board material eligibility, allocation order or availability to consume. Separate exists facts for groups A and B may have different witnesses; they do not require one instance in both. Counter Query targets remain exact-Item because each Counter UID is local to one definition. Group selection never chooses which definition a Spawn/Replace result creates.

A Pattern Rule checks an exact neighboring arrangement: `{ type: 'pattern', cells: [{ dx: -1, dy: 0, expect: { type: 'item', itemUid: expectedItemUid } }], not: false }`. Each of its one to eight unique offsets expects an Item/Group selector, `'empty'` or `'occupied'`; offsets are integers -1..1 excluding (0,0), with X right and Y down. Authored cells combine with AND and omitted cells impose no constraint. Pattern reads direct Board occupants in the pinned origin Space: held inputs, deliveries, consumed/reserved storage do not fill a cell through their owner's physical origin. An off-board or masked cell matches `empty`; it fails `occupied` and Item/Group expectations. A playable empty cell matches only `empty`, and an occupied cell matches `occupied` or its matching Item/Group selector. It has no distance, rotation or reflection search. Whole-Rule NOT and hints apply once to that combined result.

Lines require two named Condition UIDs: `enable` and `disable`. A Line can run only when Enable passes and Disable does not. Each Production binding separately requires `show` and `hide`; Show must pass and Hide must not for that binding to be visible. Disable and Hide are vetoes in their respective roles. There are no boolean availability/visibility flags or inline Line Rules. Line gates can affect new Production work and work already running; hiding a binding only changes its presentation.

A named RuleSet combines anonymous Rules with **AND**. A named Condition embeds complete RuleSets with **OR**. Primitive `not` reverses one Rule; group `not` reverses the complete AND result. `NOT (A AND B)` accepts either failed Rule after its own negation; it does not require both to fail. Group UIDs remain unique across all Conditions on their Item/Space owner. A Rule may be `constant`, `range`, `pattern`, `counter`, `in-space`, `illumination`, `light-color`, `time-fact` or `time`. Hints belong to individual Rules and explain the observed fact before NOT; negation preserves that explanation.

Light color is `{ type: "light-color", color: "#0000FF", tolerance: 0.02, not: false }` in an Item-local RuleSet. It needs a physical origin, never an Item query. It compares canonical ambient + local total linear RGB with the HEX target decoded using the Engine's existing power 2.2. Divide each vector by its largest channel (zero remains zero), then accept Euclidean distance <= tolerance. Radius is finite 0..sqrt(3) in normalized linear RGB units, not an intensity percentage. Studio and summaries show color points (1000 × radius): an author enters 15 for stored/MCP tolerance 0.015. Keep the canonical radius in JSON and MCP writes. #141EDC is about 0.0135 from blue and passes 0.02; red is sqrt(2) away and fails. No HDR clipping or brightness gate: weak and strong proportional colors match equally; nonzero gray matches white. Darkness is black, distance 1 from blue and sqrt(3) from white. Combine illumination as another normal Rule if brightness matters. Sources/time/Atmosphere read the pinned Runtime and exact physical origin, including unseen/owned Spaces. Graph and SQL preserve the RuleSet JSON without inventing an Item-reference edge or evaluating the color.

In Space is `{ type: "in-space", spaceUid: selectedSpaceUid, not: false }` in an Item-owned RuleSet. Space-owned Reaction/Interval/Lifetime logic rejects this Rule because the executing definition is already known. Engine commit/hydration and consumer entry enforce supported context with typed RuntimeInvalidError diagnostics, including exact definition paths, rather than false/unavailable fallback. Select one named definition: all global and Item-bound instances using that active definition match. Binding to an Item does not imply a storage role. The caller's physical origin and canonical instance mapping supply the fact, independently of the viewed room and without Self or an Item query. A pre-effect `contextRuntime`, when supplied, owns the active definition just as it owns origin geometry; reset may preserve the instance key while changing that definition. Missing context or definition is an error. Ordinary NOT, hints and AND/OR apply; moving Production uses its normal live pause/resume. Space usage/deletion includes the exact Rule reference; Graph exposes `rule-space` as a definition reference without runtime evaluation or an Item dependency. Do not add an Inventory yes/no predicate.

Time fact is `{ type: "time-fact", atmosphereUid: selectedAtmosphereUid, fact: "dawn", not: false }`. Select one exact Atmosphere and one period (`day`, `night`) or phase (`dawn`, `dusk`, `noon`, `midnight`). Read that Atmosphere’s authored `timing`: Day begins at Dawn and Night at Dusk; phase windows use their authored start/duration with starts included and ends excluded, including midnight wrap. Off/Fixed return primitive false for every fact; ordinary NOT may invert it. A missing UID is a configuration error. Evaluation uses the shared pinned Runtime clock and the selected Config definition, independent of current/viewed Space, runtime overrides, transitions and travelling fronts. Moving to a cave does not change a Rule selecting Forest. Both Item- and Space-owned RuleSets can use it; references block Atmosphere deletion. Graph records `rule-atmosphere` with exact occurrence, fact and NOT, while SQL preserves `atmosphereUid` and `fact` in RuleSet JSON. No fact node or runtime phase cache is created. The separate `time` min/max Rule keeps both ends inclusive; no new trigger is introduced.

For an ordinary recipe, put an authored true constant Condition on the Line's Enable and a false constant Condition on its Disable. Put true on the Production binding's Show and false on Hide. Read exact UIDs and definitions from the owning Item JSON. A name such as Always is not a runtime keyword. Saving a Condition changes its uses on that Item; a matching UID on another Item remains independent.

Optional Production `influences` embeds ordered `{ uid, title, conditionUid, modifier }` objects. UIDs are unique within that Production; each Condition resolves on its Item. Counters separately embed compatible bound changes. There is no root Influence catalogue. Active duration multipliers combine first, then signed adjustments apply to that use’s base duration. The result rounds up and clamps at zero; an unrepresentable result admits no new Job. Accepted work captures duration at start. Later Influence changes affect future starts; live Line availability still controls current progress.

To allow a Line when a bright **or** dim lamp exists, author two named RuleSets, one for each lamp, and one Condition that offers those RuleSets as alternatives. Bind the UIDs and queries to the current project:

```js
const lampRuleSets = [
  { uid: brightLampRuleSetUid, title: 'Bright lamp', not: false,
    rules: [{ type: 'range', query: brightLampQuery, min: 1, not: false }] },
  { uid: dimLampRuleSetUid, title: 'Dim lamp', not: false,
    rules: [{ type: 'range', query: dimLampQuery, min: 1, not: false }] }
];
const lampCondition = {
  uid: lampConditionUid, title: 'Enough lamplight',
  ruleSets: lampRuleSets
};
const lampAvailability = {
  enable: lampConditionUid, disable: neverConditionUid
};
const lampVisibility = {
  show: alwaysConditionUid, hide: neverConditionUid
};
```

Persist only the Condition, including its embedded RuleSets, in the owning Item’s local Conditions array, retaining peer definitions. Put `lampAvailability` on the Line while preserving its inputs and outcomes. Put `lampVisibility` on each intended Production binding while retaining its UID, Line reference and duration.

Outcome sets and individual Outcomes require named `enable`/`disable` Condition references, with availability `enable && !disable`. Set gates run before weighted selection; leaf gates run after the roll succeeds. A rejected leaf is discarded without rerolling. All gates use the operation's pinned Runtime and captured origin. Lifetime and Interval have no inline rules or enable flags. Their candidate Lines carry the availability Conditions.

Item definitions have no global instance cap. To limit a building's creation, gate its production Line with an Item-count `range` query over the intended reach. Use `spaces` for presence across all Spaces and Inventories, or a Board distance for a local condition. The rule observes live identities; it does not reserve future outcomes.

## Item Lifetime and Interval

Hint: Interval, Lifetime

`interval: { intervalMs, lines }` and `lifetime: { durationMs, lines }` each contain only a duration of at least 100 ms and a unique ordered pool of local `{ lineUid, weight }` references. Their clocks continue in ordinary held storage, independently of Line availability, while the exact identity remains alive. A Condition on a candidate Line does not pause either clock.

Each Interval pulse chooses one eligible Line by its reference weight and attempts it atomically. Item and Space timers filter candidates by Conditions and immediate input readiness. Selected Material and Counter costs are paid atomically with Outcomes; unavailable candidates spend nothing. If no Line is available or the chosen attempt is blocked, that pulse is skipped without a fallback choice, partial result, queued request, Job, buffer or delivery. A pulse outside the Board earns no catch-up work.

Lifetime fires only on its positive-to-zero transition. It chooses and attempts one eligible Line once, with the same atomic immediate-input boundary. An unavailable or blocked timer attempt consumes the event; remaining at zero never retries it. The owner remains unless an explicit Outcome removes or transforms it. Its Interval continues and its Production stays open under their own requirements after Lifetime reaches zero. There are no death scans, termination modes, work-draining phases or automatic removal at zero.

## Background playlists

Hint: Playlist Outcome, Music

`PlaylistOutcomeSchema` authors `{ type: 'playlist', playlistUid, enable: alwaysConditionUid, disable: neverConditionUid }`. `playlistUid` selects an exact named entry from `music.playlists`; omit it to return to the global `music.playlist`. The outcome changes one global, save-backed playlist selection when it settles. Audio smoothly crossfades to a random song from the new pool and continues ordinary shuffled playback. It is not a temporary Item-detail request. Selecting the current pool does not restart it. Referenced playlists must exist and cannot be deleted until their outcome references are removed.

# Cookbook: concrete compound behavior

The JavaScript fragments below are authoring values, rather than tool calls. Bind symbolic UIDs from current project reads, then insert the values with a revision-guarded `edit_item` or UID-free Line mutation. For saved write examples, request `knowledge({ topic: 'authoring' })`. Read each named schema through `schema({ format: "json" })` before adapting a fragment.

## Weighted movement targets or one/two sequential hops

Schemas: `OutcomeTableSchema`, `MoveOutcomeSchema`, `roll.GuaranteedSchema`, `roll.ChanceSchema`.

```js
const weightedMove = [[70, undefined], [25, { type: 'item', itemUid: sheepItemUid }], [5, { type: 'item', itemUid: mineItemUid }]].map(([weight, target]) => ({
  weight, enable: alwaysConditionUid, disable: neverConditionUid,
  roll: [{ type: 'guaranteed', outcome: [{ type: 'move', target, enable: alwaysConditionUid, disable: neverConditionUid }] }]
}));
const oneOrTwoHops = [{
  weight: 1, enable: alwaysConditionUid, disable: neverConditionUid,
  roll: [
    { type: 'guaranteed', outcome: [{ type: 'move', enable: alwaysConditionUid, disable: neverConditionUid }] },
    { type: 'chance', chance: 0.5, outcome: [{ type: 'move', enable: alwaysConditionUid, disable: neverConditionUid }] }
  ]
}];
```

**Pitfall:** weighted sets choose one alternative; ordered rolls coexist in that set. Each Move uses its own Wander or target selector; only an explicit Lock Outcome retains the selected Line in its weighted consumer pool. Each invocation advances at most one neighboring step/contact. It can invoke Apply/Receive or receiver transport. No legal route or rejected contact blocks the complete attempt, keeping a paid Job ready and consuming an Interval pulse. Earlier movement, payments and new Locks roll back with a later sibling rejection. An existing Lock released by a true Unlock Condition stays released even when that attempt fails. These values replace only the definition’s Outcome table. Retain its inputs and enable/disable pair; duration, Default and visibility remain on Production.

## Wash a tool while replacing its receiver

Schemas: `InteractionSchema`, `LineSchema`, `ReplaceOutcomeSchema`, `ItemOutcomeSchema`. Append the binding and both Lines to the dirty brush, retaining its existing peers and using fresh immutable local UIDs.

```js
const removeBrush = {
  uid: removeBrushLineUid, title: 'Spend dirty brush', input: [],
  enable: alwaysConditionUid, disable: neverConditionUid,
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid,
    roll: [{ type: 'guaranteed', outcome: [{ type: 'remove', enable: alwaysConditionUid, disable: neverConditionUid }] }] }]
};
const washAtWater = {
  uid: washAtWaterLineUid, title: 'Wash brush', input: [],
  enable: alwaysConditionUid, disable: neverConditionUid,
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid,
    roll: [{ type: 'guaranteed', outcome: [
      { type: 'replace', itemUid: dirtyWaterUid, enable: alwaysConditionUid, disable: neverConditionUid },
      { type: 'item', subject: 'item', itemUid: cleanBrushUid, quantity: { min: 1, max: 1 }, placement: 'drop', enable: alwaysConditionUid, disable: neverConditionUid }
    ] }] }]
};
const washBrush = {
  uid: washBrushInteractionUid, on: 'apply',
  selector: { type: 'item', itemUid: waterUid },
  dragged: [{ lineUid: removeBrush.uid, weight: 1 }],
  receiver: [{ lineUid: washAtWater.uid, weight: 1 }]
};
```

**Pitfall:** Dragged Remove spends the brush; Target Replace retires Water and creates a fresh identity at its exact cell. The clean brush is a new identity around the captured receiver and needs capacity. Reverse dragging requires its own source binding. For a surviving tool, omit its Dragged branch unless an explicit Self relocation is needed; Apply always runs Dragged before Target.

## A portable container with separate Item and player routes

Schemas: `InteractionSchema`, `SpaceDestinationSchema`, `SpaceOutcomeSchema`, `LineSchema`, `ProductionSchema`.

```js
const destination = { type: 'inventory', spaceUid: bagSpaceUid };
const carryIntoBag = {
  uid: carryIntoBagLineUid, title: 'Carry into bag', input: [],
  enable: alwaysConditionUid, disable: neverConditionUid,
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'item', subject: 'self', placement: 'drop', destination: { ...destination, owner: 'interaction-target' }, enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
const bagTransport = { uid: bagInteractionUid, on: 'receive', selector: { type: 'any' }, dragged: [{ lineUid: carryIntoBag.uid, weight: 1 }] };
const enterBag = {
  uid: 'line:open-bag', title: 'Open bag',
  enable: alwaysConditionUid, disable: neverConditionUid,
  input: [],
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'space', space: destination, enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
const carryOutside = {
  ...carryIntoBag, uid: carryOutsideLineUid, title: 'Carry outside',
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'item', subject: 'self', placement: 'drop', destination: 'previous', enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
const windowTransport = { uid: windowInteractionUid, on: 'receive', selector: { type: 'any' }, dragged: [{ lineUid: carryOutside.uid, weight: 1 }] };
const leaveBag = {
  uid: 'line:look-outside', title: 'Look outside',
  enable: alwaysConditionUid, disable: neverConditionUid,
  input: [],
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'space', space: 'previous', enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
const enterBagProduction = {
  uid: openBagProductionUid, lineUid: enterBag.uid,
  runtimeMs: 0, default: true, ui: 'simple',
  show: alwaysConditionUid, hide: neverConditionUid
};
const leaveBagProduction = {
  ...enterBagProduction,
  uid: lookOutsideProductionUid, lineUid: leaveBag.uid
};
```

Put `bagTransport` in the bag’s `interactions` array, `carryIntoBag` and `enterBag` in its `lines`, and `enterBagProduction` in `production.lines` with the intended queue capacity. Put `windowTransport`, `carryOutside`, `leaveBag` and `leaveBagProduction` on the Inventory window Item in their corresponding fields. Keep only one Default per Item Production; retain existing peer definitions and bindings when replacing arrays.

**Pitfall:** receiver-owned transport moves the incoming Item; a Space outcome moves the player. The room is lazy and keyed by exact owner instance plus Space UID. Later use preserves its contents and identities. Destroying the bag recursively destroys the room and its contents. Use the same Space UID for Inventory navigation and transport on one exact owner. All existing global and Inventory instances keep simulating while unseen. `previous` is the last committed navigation, not a return stack; a route through several rooms needs an intentional return design.

## Send a physical completion marker to another world Space

Schema: `ItemOutcomeSchema`.

```js
const notifyHome = {
  type: 'item', subject: 'item', itemUid: noticeUid,
  quantity: { min: 1, max: 1 }, placement: 'drop', destination: { type: 'space', spaceUid: homeSpaceUid },
  position: { x: 2, y: 1 }, enable: alwaysConditionUid, disable: neverConditionUid
};
```

**Pitfall:** both zero-based coordinates must fit the initial target dimensions when saving (selected Space definition). The selected origin may be occupied. Ordinary placement and its full-quantity capacity check happen first; the new Items then attempt Apply/Receive against a different occupant at the authored address. Keep at least one free cell for one output even if its Apply/Receive consumes it. No matching rule retains ordinary placement; a matching Apply/Receive that cannot settle blocks the owning attempt. Production may await its result under normal completion policy, while a blocked timer event is consumed without automatic retry. Placement-born interactions and nested Move/reaction interactions share a finite work allowance; exhaustion leaves ordinary placement in place. A later runtime Space can shrink the Board; ordinary nearest-empty placement still applies, with unchanged pending/discard capacity rules. Omit `position` with an explicit global/Inventory/Previous destination to start nearest-free placement at the actual destination geometry center, without portal introspection, portal RNG, player navigation or a Space reset; capacity still matters. Arrival alone does not run Receive. Omitting `destination` uses the captured physical origin, even when a preceding outcome navigates the player. Discover the actual home Space UID from project reads. To emit once, use a one-shot Lifetime response, or explicitly Remove the producer as part of its intended Production result. Room revisits do not reset its state. The marker must have a consumer in its destination Space.

## An actor retires when that marker arrives

Schemas: `ReactionSchema`, `LineSchema`, `RuleSetSchema`, `ConditionSchema`, `QuerySchema`, `RemoveOutcomeSchema`. The actor observes the marker through a Condition; this does not consume or change the marker. Bind that Condition and the retirement Line in the actor's `reactions`. Preserve its other fields. The marker must be on the actor's Board at a positive distance.

```js
const noticeQuery = { selector: { type: 'item', itemUid: noticeUid }, distance: 'far' };
const retire = {
  uid: 'line:task-finished', title: 'Task finished',
  enable: noticePresentConditionUid, disable: neverConditionUid,
  input: [],
  outcome: [{ weight: 1, enable: alwaysConditionUid, disable: neverConditionUid, roll: [{
    type: 'guaranteed', outcome: [{ type: 'remove', enable: alwaysConditionUid, disable: neverConditionUid }]
  }] }]
};
```

First author `noticePresentConditionUid` with an exists Rule over noticeQuery. Add retire to the actor's definitions and `{ uid: 'reaction:task-finished', title: 'Task finished', conditionUid: noticePresentConditionUid, lines: [{ lineUid: retire.uid, weight: 1 }] }` to its `reactions`. For competing movement Lines use that Condition as Disable, preserving existing veto alternatives. The immediate attempt explicitly removes the actor while leaving the marker in place. An absent Outcome would leave the actor unchanged and still settle a successful no-op.

**Pitfall:** a Reaction remains waiting while its Condition is true and no candidate can settle. A blocked attempt applies no partial inputs or Outcomes, and retries at most once per fixed step. False cancels/rearms the activation; after success it must become false before another true can open a new one. This Line settles immediately without creating a request, Job, buffer or delivery. Explicit removal is what makes the actor disappear, so verify the resulting Runtime. Give the marker a separate purpose or cleanup route if it should not remain on the Board. Omit an absent Outcome table instead of saving an empty array.

### Atmosphere Outcome

Use `{ "type": "atmosphere", "atmosphereUid": "<existing UID>", "enable": "<local true Condition UID>", "disable": "<local false Condition UID>" }` in an ordinary Item or Space Line. It targets the exact captured physical-origin room, even while another room is viewed; navigation and placement anchors do not redirect it. It never edits shared definitions or initializes a destroyed instance. Global and two owned instances stay independent. The uniform transition lasts one game minute; a different selection freely retargets the current mixture, same target preserves progress, and ordered unstarted choices end at the final target. Later failure rolls the owning attempt back. Exit/re-entry and save/load retain source/target/progress after the initiating Item is gone. Assignment advances no clock, Job or timer and introduces no extra Condition/Reaction phase. Reset clears selection; Item rolls may subsequently select for the same rebuilt instance, while retired Space generations stop their tail. Destruction removes exact state. Missing/deleted references reject without clearing authored choices. Graph `atmosphere-outcome` is an origin-local reference with exact operation/set/roll/leaf provenance, excluded from acquisition outputs. SQL `outcomes.atmosphere_uid` joins `atmospheres.uid`.

## Targeted Drop

Only `type: "item", subject: "item", placement: "drop"` supports targeting. Keep the existing global `destination` plus `position` for coordinates. Alternatively omit both and use `target: { type: "query", query: { selector, distance } }` for the nearest matching Board Item from the actual action origin, or `target: { type: "space", spaceUid, selector }` for one matching Item in that actual global instance. The selector is the shared Item / Group / Any selector. Local ties use Manhattan distance then y/x/ID; remote uses y/x/ID with no distance or fake origin. A missing room initializes transactionally at first-use application, then selects one real Board Item. Earlier sibling initialization is reused without reset; later first-use Drops may select earlier results. Existing-room targets remain pinned, with no stale-target fallback. Initialization and its facts roll back with any later block.

The complete quantity must fit through ordinary placement before only the first new identity attempts standard Apply/Receive. No rule means ordinary spawn; remaining siblings never retry. Exact Item targets retain identity, definition and cell: disappearance or movement/replacement blocks the entire attempt rather than selecting another match. A selected Apply/Receive rejection rolls back all siblings, payments and facts. Full Board rejection precedes Apply/Receive. Coordinate targeting reads its addressed cell; an empty cell does not trigger an interaction. A waiting Reaction resolves a new target on its ordinary retry. Self, Random and Inventory transport keep their own contracts. Graph's `drop-target` is an authored reference, never a produced Item.

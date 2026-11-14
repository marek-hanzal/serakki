# Serakki Engine

The native Rust implementation runs beside the TypeScript engine. Standalone
tools and the desktop [Worker shadow](../src/game-worker-shadow/README.md) exercise the
same core. TS retains canonical Worker authority; Rust has no save writer, resource
catalog or presentation authority.

The core supports saved controls, explicit host preferences, Production start and fixed-step replay:
complete disjoint Board material allocation, recursive Inventory
destruction, paid Job creation, Tick-only completion for all durations and ordered committed
events. Jobs and Item Intervals share every authored Outcome variant through
sequences, Chance rolls and weighted alternatives. This includes nested paid Orders,
Move and Apply/Receive, fresh Item placement and exact Self relocation, lifecycle cleanup,
Space/Inventory navigation and reset, Atmosphere and Playlist selection. Exact Studio fixture relocation reuses surviving-identity placement without contact, navigation or Space initialization; its recorded native receipt and rejections keep shadow coverage continuous.
Available supports Item-local AND/OR/NOT trees over every authored Rule: Self Counter,
Time, Range, Pattern, In Space and Atmosphere (with an optional daily phase).
The Worker independently bootstraps from the original fresh-game request or saved State,
the same immutable Config and explicit current preferences. Restore binds definitions, preserves saved receipts and
issues revisions in saved Item order; a fresh world starts empty and initializes its
authored Spaces in a separate atomic start. Native domain checks admit the resulting
Runtime. Full authored Config validation remains TS-owned. The standalone checkpoint
constructor remains available for isolated comparisons.

## Ownership and Rust grammar

Marek's 2026-11-07 decision authorizes the same flat semantic ownership as the TS engine.
Rust uses src/<domain>/<kind>/<snake_case>.rs; domains use Rust's snake_case spelling.
lib.rs only declares exact module owners through paths. Structs, enums, methods and
Result retain native grammar; there is no Effect interpreter, catch-all barrel or
generic backend framework. New independent policies belong to peer semantic domains.

| Domain | Exact entrypoint | Owns |
| --- | --- | --- |
| game_runtime | [Runtime](src/game_runtime/service/runtime.rs), [RuntimeItem](src/game_runtime/schema/runtime_item.rs) | One checkpoint, unpublished draft, transient revisions and atomic state/event assignment |
| game_persistence | [Checkpoint](src/game_persistence/schema/checkpoint.rs), [from_state](src/game_persistence/service/from_state.rs) | Portable codec and original saved receipt hydration |
| game_start | [from_config](src/game_start/service/from_config.rs), [start](src/game_start/service/start.rs) | Empty fresh Runtime and ordered atomic initial Space setup |
| game_config | [GameConfig](src/game_config/schema/game_config.rs) | Immutable Config source and prepared Item fields |
| counter | [CounterNumber/State](src/counter/schema/counter.rs), [apply_change](src/counter/service/apply_change.rs) | Canonical integer hundredths, fixed technical bounds and an atomic Item/fact change |
| condition | [evaluate_condition](src/condition/service/evaluate_condition.rs) | Ordered definition/context preflight, iterative boolean evaluation and exact Rule provenance |
| item_location, item_query | [BoardLocation/Distance](src/item_location/schema/board_location.rs), [Query](src/item_query/schema/query.rs) | Board coordinates, reach and authored selectors |
| production | [Production](src/production/schema/production.rs) | Owned recipe and input contracts |
| production_input | [resolve/apply inputs](src/production_input/service/line_inputs.rs), [allocator](src/production_input/fn/allocate_materials.rs) | Narrow-first disjoint material allocation and destructive cohort consumption |
| production_job | [start_line](src/production_job/service/start_line.rs), [attempt_completion](src/production_job/service/complete_job.rs), [Job](src/production_job/schema/job.rs) | Paid start, captured work, inner atomic completion and ready blocked retry |
| outcome | [apply_outcome_plan](src/outcome/service/apply_outcome_plan.rs), [attempt](src/outcome/service/attempt_outcome_plan.rs), [Order](src/outcome/service/order_outcome.rs), [Drop](src/outcome/service/apply_drop.rs), [lifecycle](src/outcome/service/apply_lifecycle.rs) | Pinned tables, ordered domain dispatch, paid Orders, explicit destinations, identity retirement and table-local direct Move allowance |
| item_move | [read_move_path](src/item_move/fn/read_move_path.rs), [apply_move](src/item_move/service/apply_move.rs) | Pure live route selection and transactional one-step movement/contact |
| item_placement | [read_geometry](src/item_placement/service/read_geometry.rs) | Active-instance Board dimensions and mask geometry |
| item_apply_receive | [apply_receive](src/item_apply_receive/service/apply_receive.rs), [read_interaction](src/item_apply_receive/service/read_interaction.rs), [apply_interaction](src/item_apply_receive/service/apply_interaction.rs) | Exact direct admission/receipt, first structural rule selection, author/participant contexts, two-branch savepoint and cursor acknowledgement |
| item_interaction | [hold](src/item_interaction/service/hold_item.rs), [release](src/item_interaction/service/release_item.rs), [drop](src/item_interaction/service/drop_item.rs) | Exact transient hold ownership and transactional semantic/exact drag intents |
| atmosphere | [runtime](src/atmosphere/service/runtime.rs), [state](src/atmosphere/schema/atmosphere_state.rs) | Exact-instance target, retargeting and step-start-instance fixed-step transition progress |
| atmosphere | [read_observation](src/atmosphere/service/read_observation.rs) | Effective context assignment and pinned-clock daily phase observation |
| item_schedule | [advance](src/item_schedule/service/advance_schedules.rs), [ScheduleState](src/item_schedule/schema/schedule_state.rs) | Exact owner/UID phases, consumed pulses and identity-bound attempt ordinals |
| game_tick | [replay](src/game_tick/service/advance_runtime.rs) | Fixed clock quantum, all-room cadence, frozen continuation, work credit and per-step navigation |
| space | [remove_item](src/space/service/remove_item.rs), [destroy_inventories](src/space/service/destroy_inventories.rs), [resolve_space_instance](src/space/service/resolve_space_instance.rs), [reset_space](src/space/service/reset_space.rs) | Lazy instance initialization, Inventory bindings, reset, recursive lifetime cleanup and evacuation |
| game_event | [GameEvent](src/game_event/schema/game_event.rs) | Calculation facts and final ordered publication |
| runtime_identity | [RuntimeIdentity](src/runtime_identity/service/runtime_identity.rs), [identity order](src/runtime_identity/service/identity_order.rs) | Independent identity allocation outside rollback and locale-independent ordinal UTF-16 ordering |
| runtime_record | [RuntimeRecord](src/runtime_record/schema/runtime_record.rs) | One ordered value owner for Counter receipts, Inventory bindings, initialized instances and Atmosphere overrides |
| game_random, game_time, game_cheat | [seeded RNG](src/game_random/service/seeded_random.rs), [clock](src/game_time/schema/game_time.rs), [cheats](src/game_cheat/schema/cheat_state.rs) | Gameplay entropy, four-decimal game minutes, saved cheat history/speed and explicit cheat permission |
| game_worker | [Engine](src/game_worker/service/engine.rs), [native addon](native-addon/src/lib.rs) | Finite core dispatch, coverage admission and Node-API lifetime |

## Transactions and paid starts

Runtime clones one private state/gameplay-random candidate and buffers its facts. Reads
receive the immutable predecessor separately. Checkpoints share ordered Item/Job arrays,
their immutable fields, Space-instance bindings and sparse Atmosphere overrides through
single-threaded Rc ownership. A real write first detaches its shared array and then the
addressed Item or Job fields. Missing, unchanged and saturated Counter changes, stale
holds, absent cleanup and unchanged schedule receipts keep their arrays shared. Counter
preparation completes admission, identity allocation and its fact before array detachment;
application immediately writes the same selected Item. Due Interval attempts still run
when a saturated receipt is unchanged. Settled Atmosphere fronts retain
the shared map; Space cleanup detaches it only when an override is actually removed.
No interior mutable payload is shared.
These four runtime records enumerate canonical array-index keys `0..4294967294` first in
numeric order, then all other exact keys in insertion order, matching JS property records.
Overwriting retains a key's position; deletion preserves its peers and reinsertion appends
an ordinary string key. The serde transport retains incoming insertion order before each
record applies this policy. Static definition catalogs, Schedule maps, holds and revision
maps keep their existing owners and representations.
Runtime retains lazily prepared ID slots and ordered Space membership for its checkpoint.
Drafts and savepoints share that immutable preparation and adopt it with their State; every lookup reads current
Item values. Drop, force removal, Space reset and cheat spawn invalidate it before changing
membership or physical Space. Counter, clock, hold and same-Space position writes preserve
it. This preparation is transient and proves neither Conditions nor Runtime validity.
Scalar ID reads reuse an existing preparation and otherwise keep their exact linear search;
they never prepare a population for one lookup.
The frozen Interval cohort can seed its slot hints from an already prepared population
with unique IDs. An accepted removal of one root without Inventory cleanup carries its
exact ordinal through the draft. The cohort uses that ordinal to repair shifted hints
and falls back to a complete lookup when the edit cannot prove the new slots.
A rejected parent discards all payments,
destruction, provisional Jobs, navigation, facts and gameplay draws. Issued identities
remain consumed: a rejected attempt cannot recycle a Job or revision token. Successful
publication coalesces navigation and filters transient work/removal facts against the
final state, then advances the sequence once. Previous membership stores only receipt
participants and stops the Item scan once all requested IDs are found. Job membership is
prepared only when a batch can publish a start; completion or abort anywhere in that batch
keeps its start receipt. Event-free unchanged work publishes nothing.
The canonical transaction validates the complete settled candidate before projecting
events or assigning State and gameplay entropy. Invalid late Outcomes therefore discard
earlier payments, destruction and work just like the TS commit boundary.

Engine takes exclusive ownership of one immutable Config and a private Runtime. Only that
session may reuse successful admission: the first transaction always runs complete checks;
later candidates reuse Counter/Schedule proofs for identical, same-ordinal Rc Item fields.
ID, Board and Inventory checks reuse a valid predecessor only when their actual ordered
inputs and registry/navigation values remain equal. Atmosphere reuse requires the same
optional override map and instance-registry Rc payloads. Job reuse requires the same
Job-array Rc payload and unchanged ordered Item ID/definition identities. A changed Job
array immediately retains the complete checker without a Job-prefix scan or extra owner
UID preparation. Changed inputs retain complete checks; scalar references are always checked. Provenance advances
only after all checks and sequence admission; recorded rollback restores it with the
checkpoint. Standalone Runtime and direct validation
never acquire this session proof, so native callers may change Config without stale reuse.
No validation receipt enters State or events, retains Item history, or relies on raw addresses.

Simple mode and active cheat permission arrive as required session preferences, outside
Runtime and portable State. Every preference update is replayed, including input-only
changes. Its canonical transaction records only monotonic `everEnabled`; host permission
remains the latest supplied input when a Runtime candidate is rejected. Saved cheat state
retains `everEnabled` and `speedUpGameplay`. The benchmark explicitly pins both preferences
off for both kernels.

Production resolves start-only Available, Run while and every input before busy-owner admission.
Both gates use captured Condition facts for nested Order; paid work subsequently rechecks only
live Run while, including ready zero-duration Jobs. Start pays and creates work without applying its output. Inputs contain only consumed materials. Counter requirements use Conditions and changes use
ordinary Outcomes. Material reach is
Chebyshev; preference is Chebyshev distance, y, x and ID. One stable narrow-first matching uses
alternating paths across overlapping selectors. Self and other Spaces cannot supply
material. Consuming another Item aborts its paid Job without refund or output. A provisional
Job precedes material destruction, and nested Inventories
lose contents, work and Atmospheres
without lifecycle output or refunds. Independent rooms survive. No consumed cohort,
input buffer, reservation or payment journal enters State.

Condition preflight visits authored primitives before boolean short-circuiting. A Rule's
reference admission precedes its origin check, while earlier context checks still precede
later static failures. The first spatial Rule admits the origin once. Context supplies the
active instance definition and geometry; pinned facts supply query occupants and clock;
exact supplied Self supplies Counter values. Range includes busy/Self
identities and `spaces` includes all initialized global/Inventory Boards. Pattern inspects pinned
neighbors even when later context geometry masks their cells. Count bounds remain portable
safe integers rather than address-space-sized values.

TS and Rust admit the same canonical numbers: Counter definitions, values, comparison
bounds and deltas round to hundredths; GameTime rounds to ten-thousandths of a minute.
Rounding follows JS Math.round (half ties toward positive infinity), with positive zero.
Admission checks finite raw input and the technical range before rounding: Counter is
within ±1,000,000 and time is in [0,1440). A time rounding to midnight wraps to zero.
Config and save admission normalize before Conditions or gameplay reads; saved Counter
bounds validate the resulting value without clamping or reinitializing it. Rust
stores only the canonical integer units. TS candidate validation verifies canonical values
without rewriting the Runtime. A zero Counter delta issues no Counter revision or fact.

The project Counter catalogue owns identity and Name only. Item Counter entries seed fresh
instances; each Runtime/Saved Counter owns its value and fixed min/max independently of
those defaults. Admission checks catalogue membership and each receipt's own bounds.
Only an omitted Counter endpoint is open; explicit null is rejected for initial equipment,
saved receipts and numeric Rules. A missing numeric Counter disables its complete Condition
before boolean AND/OR/NOT;
`has-counter` remains a normal presence boolean. Missing Counter deltas are successful
no-ops, while held Item admission and malformed catalogue references retain rejection.

Atmosphere Rules match identity without a phase, including empty timelines. Explicit phases follow the last reached phase through daily visual blends. The stored target is active immediately for both forms through visual handoffs; named global observation requires an existing instance and does not initialize it. Rust reads only the phase identity and clock; incident-light sampling remains a renderer concern in TypeScript. This is boolean gameplay evaluation; Worker explanation/hint presentation remains part of the unported bridge.

Completion clones only its private output candidate, detaches the ready Job there and
resolves every selected gate and roll against the pre-detachment snapshot. A placement
block discards all candidate outputs and retains paid ready work; errors reject the whole
parent transaction. Neither path charges inputs again. Completion randomness derives from
the Job identity, owner and recipe, independent of retry count, Tick grouping and gameplay
Random. Minted identities remain outside rollback.

Table preparation keeps the author definition, exact captured Self, physical origin and
placement anchor separate. Conditions and Order populations read pinned ancestor facts;
the prepared table borrows that snapshot for its execution scope. Payment and movement
read the live candidate. Interactions prepare both configured
participant branches before applying either, then publish their state, facts, cursor and
gameplay draws together. A rejected inner attempt discards its private candidate. Each Production or Interval table admits at most 128 living, unheld direct Moves. Move contact still runs Apply/Receive, whose branches exclude Move; no visited-interaction path or shared recursive allowance exists. Orders only admit paid work and cannot recursively complete it. New work joins a later eligible Tick cohort, even when its duration is zero.

Rust uses closed error and operation-result enums. Ordinary unavailable/blocked outcomes
retain typed causes, distinct from invalid data, unported coverage and hard canonical Job
invariant failures. Expected refusal is caught by typed variants, never by wire tag text.
Concrete failure reasons belong to their Condition, Atmosphere, Production, input, Move or
interaction domain; the runtime error channel only integrates them and projects wire tags.
The portable checkpoint excludes transient Item holds; terminal RuntimeItem removal
snapshots retain them exactly.

A hold validates the current Board reference without publishing a revision or event.
Release matches the exact hold token and cannot clear a successor. Drop releases the hold
only inside its private candidate, then resolves selected Apply, Receive, Move or Swap.
Refusal discards attempted gameplay and releases the exact owned hold. Successful movement preserves paid Jobs.
`RuntimeItem::is_available` and `assert_available` own action eligibility and expected refusal; physical queries keep held identities. Job clocks continue but completion waits, held Interval pulses are consumed without action, and containing Space lifetime overrides a hold.
Self Drop resolves its captured destination before reading the first current owner and
admitting relocation availability. Destination initialization identities remain consumed
on rejection. Placement cycle detection follows exact immutable Item objects, including
distinct same-ID occurrences in an unpublished candidate. Cheat spawn and Outcome
placement share JS Number Manhattan arithmetic with row/column ties.

Space initialization is lazy and identity-owned. Reset retains the addressed instance and
creating Inventory binding, destroys interior work silently and evacuates a destroyed view.
Explicit Remove/Replace instead abort root work and retire exact Self; replacement creates a
fresh identity at the released cell. An explicit `counter-transfer` leaf copies one live
Counter receipt captured immediately before that table's successful Replace into its exact
newborn successor. The receipt never crosses table, branch, nested operation or pulse
boundaries. Transfer without a successful Replace, an absent source Counter or a retired
successor is a no-op. Other Self leaves remain tied to the retired original identity.
Atmosphere progress runs after Intervals for all instances initialized at step start.
Duration retains authored precision; each 100 ms step earns 0.0375 game minutes rounded
to four decimals. Same-target selection does not restart the front; retargeting starts
from the previous target.

Explicit `simulation.advance` replays 1–6000 ordinary 100 ms steps under one transaction.
Each step earns 0.0375 game minutes, freezes all Job continuation decisions, credits
the complete cohort, then attempts ready outputs by stable ID. Every initialized room runs
every step, independently of presentation. Frozen continuation and later live operations
share topology ordinals; actual Item values are borrowed only during the runnable prepass,
before credit or completion. No background bucket, saved rotation cursor or per-room clock
exists. Each step settles navigation before the next one, while only the final State and
coalesced events publish. Paid work never automatically restarts.

Intervals follow Jobs using the step-start identity cohort. All clocks on one
owner advance before its authored attempts; an unavailable or blocked pulse is consumed.
Each UID keeps its sub-step remainder and saved next-pulse ordinal. Fresh Drop initializes
full Interval periods. New identities wait for a later eligible step; successful, unavailable,
no-op and blocked pulses all consume their ordinal and keep repeating. Available is evaluated
once per pulse against its pinned attempt snapshot. Each attempt is atomic; no observation
waves or fixed-step world-settling pass follows the normal phases.
An unconditional sequence containing exactly one unconditional Counter applies the same
atomic Counter Item/fact change directly, without a whole-world savepoint or unused random
stream. Every larger or conditional plan retains its ordinary pinned candidate.
Ordinal advancement follows JS Number behavior inside the unpublished candidate, including
saturation at 2^53. Final admission rejects a surviving unsafe receipt. An owner removed
by its pulse can finish successfully, retaining the advanced ordinal in its terminal fact.

Checkpoint clones share both ordered arrays and their payloads; other owned scalar values
are still copied. `RuntimeItem` admits only its
exact current fields and rejects unknown properties. Session revisions and Item holds are
transient metadata excluded from portable State; terminal snapshots explicitly carry the
revision and any live Item hold.

## Continuous comparison

[shadow-runner.ts](shadow-runner.ts) hashes current source, dependencies, fixtures and
the exact native addon before importing TS owners and rejects evidence if those inputs change.
[shadow.ts](shadow.ts) exercises saved controls and transient preference updates.
[production-shadow.ts](production-shadow.ts) hydrates the shared synthetic world, then
independently advances TS and native Rust through start/refusal/retry operations. It compares
complete State, commit sequences, result/error tags and the entire ordered event stream,
including exact removed Runtime snapshots. Identity entropy is aligned explicitly;
no Job IDs, revisions or terminal snapshots are erased to manufacture equality. Rust's
paid State also passes the current TS save hydration boundary.
[completion-shadow.ts](completion-shadow.ts) compares continuous zero/timed Tick completion,
post-clock continuation, pause/resume and offscreen work, grouped and separately published
steps, and a blocked Drop followed by material cleanup and successful retry. It also passes
the resulting saved State through current TS hydration.
[autonomy-shadow.ts](autonomy-shadow.ts) compares combined Job/Interval phases,
newborn timing, all-room credit and grouped/split replay. A later
material consumption compares the exact terminal Item snapshot, including saved Interval receipts,
interaction acknowledgements and revision. The resulting autonomous State also passes TS hydration.
Two small ordered-Time traces use fixed Unicode identities for Jobs and Intervals.
English and Czech runs must reach the same ordinal order, State and ordered facts. Reports
retain the resolved host locale and a separate per-locale artifact.
[outcomes-shadow.ts](outcomes-shadow.ts) owns the continuous comparison boundary shared by
[space-shadow.ts](space-shadow.ts), [movement-shadow.ts](movement-shadow.ts) and
[remaining-shadow.ts](remaining-shadow.ts). Their traces combine Atmosphere cadence and
retargeting, navigation/reset, Move contacts, placement-only Drop, exact identity retirement, live Order
payments under captured gates and populations, and late rollback. Native Move proofs also exercise the table-local 128-Move allowance and fresh subsequent attempts.
A two-dimensional material world distinguishes current TS Chebyshev preference from the
previous Rust Manhattan implementation; destructive Inventory cleanup must follow the
same selected stock.
A valid material demand above four billion units opens normally and refuses Production
atomically; allocation is bounded by real candidates rather than the requested quantity.
[conditions-shadow.ts](conditions-shadow.ts) compares spatial counts/patterns, captured
facts with live nested material consumption, newborn context admission,
and daily/transition/global Atmosphere-phase lifetime.
[recorded-shadow.ts](recorded-shadow.ts) calls the actual TS domain operations directly
against the recorded native ABI. Each kernel acquires the original new/save request once,
then advances independently. The trace compares exact hydration and per-call identity
tapes, live revision/hold maps, raw return values (including void/null), State and every
ordered fact. It includes hold/release/drop, busy work and destructive interaction receipts,
fractional numeric admission and canonical reads, transient Interval ordinal retirement
and a rejected late commit followed by a valid mutation. Terminal facts are compared as actual generated
JSON, including transient values that a stricter client event reader could reject; their
snapshots are never erased or repaired. This trace needs no Worker or application wiring.

Rust is never refreshed from TS between operations. Unsupported work permanently ends
continuous coverage in that Engine instance. An explicit new checkpoint opens another
interval and proves nothing about the missing interval. Seeded gameplay uses the installed
Effect ISAAC algorithm, including UTF-8 little-endian seed words, reverse result consumption
and exact 53-bit draws. Nested numeric seed tickets use ECMAScript number formatting
shared by the Rust tests and native addon. ISAAC state remains heap-owned. Cloned streams share immutable state until
their first draw detaches it, so transactions without draws copy neither arrays nor heap
allocations for randomness. The algorithm and draw order remain unchanged.

The utility is headless. The Production request uses the shared operation vocabulary
and an explicit recipe UID to exercise the core. The internal recorded ABI additionally
accepts primary-admitted origins, exact cancellation, the inner single-recipe Action
start, cheat Item commands, explicit Space reset, game start and hold/release/drop. TS retains client admission and
publication; the native dispatcher does not reproduce UI decisions.

`apply_recorded_json(operation_json, identities_json)` accepts one call's raw opaque identity
tokens in issuance order. Its ordinary Applied fields are accompanied by `identityReplay`
status/counts and exact living revision/Item-hold maps under `runtimeIdentity`. Ordinary
`apply_json` retains its existing shape and independent namespace mode. Tape exhaustion or
unused entropy restores this call's private Rust predecessor and permanently ends coverage
with `IdentityReplayError`; no replacement IDs or TS checkpoint rebase conceal a mismatch.
Complete placement capacity is admitted before origins or identities; Random then chooses a
fresh enabled origin for each identity against the evolving draft's claims.

`from_session_json(source, identities_json)` independently acquires the original new/save
request with the actual TS hydration identity tape. Its one-shot `bootstrap_json` receipt
compares the empty or restored sequence-zero Runtime before startup and settings calls.
Each recorded success also distinguishes `void` from an exact returned value: full hydrated
Items, Jobs, raw Runtime candidates and drop receipts. The Worker compares the
original core tuple result after canonical assignment, independently of State equality.
This is not a comparison of outer UI projections or read-only query replies.

Runtime admission composes concrete checks owned by Counter, Item Schedule,
Production Job, Space and Atmosphere. Those domains own their reason variants; Runtime
owns the aggregate issue order, identity uniqueness and world occupancy checks.

The internal [RustErrorSchema](../src/game-worker-shadow/schema/RustErrorSchema.ts)
retains complete supported domain failure data separately from diagnostic messages and
the unchanged client error protocol. Recorded failures compare actual TS fields, including
RuntimeInvalid issues, placement reasons and Interaction availability's exact deciding
Rule/provenance/hint. Boolean checks and explanations share one Condition evaluator;
explanation follows the same ordered witness search as TS without reevaluating the tree.
The standalone recorded `internal.applyReceive` probe reaches that core refusal directly;
it accepts selected participants with exact revisions, without an Item-hold argument.
It follows the direct TS core's admission: equal IDs reject before lookup/revision,
missing rules retain their typed error, and selected cross-Space participants are accepted.
The operation is absent from the Worker client protocol; ordinary player interaction
retains its caller-owned Board admission.

## Validation scope

Existing TS proofs remain authoritative for the reference. They cannot establish the new
Rust transaction, allocator or evaluator behavior, so the smallest native counterparts live
under [test/engine-rust](../test/engine-rust):

- transactions.rs: rejected draft/entropy/sequence, lost unsupported coverage and installed
  Effect seeded vectors through Unicode input and ISAAC refill.
- production_start.rs: full late rejection after payment, nested destructive cleanup,
  provisional work and evacuation, preserving earlier receipts and issuing a fresh retry
  identity; disjoint stock, insufficient materials and busy-owner refusal; exact recorded
  identity consumption, live revision/hold metadata and whole-call tape mismatch rollback.
- conditions.rs: local scope, nested negation, exact Counter/clock boundaries, pinned spatial
  membership/context geometry and ordered reference/origin admission with Rule provenance.
- atmosphere_conditions.rs: exact daily/midnight/handoff phase windows, pinned clock versus
  context assignment, optional phase admission and invalid-reference diagnostics.
- job_completion.rs: complete blocked output rollback, paid retry/restore randomness,
  deferred zero-duration payment and pinned completion gates.
- tick.rs: post-clock frozen continuation, all-room progress across save/load and
  complete budget rollback when a later step leaves an invalid candidate.
- intervals.rs: consumed blocked/unavailable pulses, fresh/moved owner timing, saved UID
  phase and ordinal stability across restore, reordering and replay grouping; unsafe
  transient ordinals in retired snapshots versus full rollback for surviving receipts.
- space_atmosphere.rs: fractional transition timing, lazy authored initialization, retained
  Inventory binding and destructive reset with nested evacuation.
- move_drop.rs: pure route geometry, transactional contacts, exact Self relocation,
  destination capacity, initialized complete-cohort placement and unchanged addressed targets.
- lifecycle_interaction.rs: same-cell replacement, transient/persistent codec separation,
  two-branch author/Self contexts, acknowledgement rollback, mandatory subject retirement,
  and explicit live Counter transfer with whole-plan rollback and save hydration.
- order_outcomes.rs: captured population and gates with live payments, deferred chained
  Jobs across frozen Tick cohorts, and two-dimensional material selection/cleanup.
- bootstrap.rs: independent fresh/save acquisition, ordered atomic startup, rich receipt
  preservation, definition binding and invalid Runtime rejection without repair; fractional
  inputs normalize before Conditions, with negative half ties and midnight wrapping.
- item_interaction.rs: exact hold lifetime, stale intent precedence, semantic/exact Drop,
  paid movement, Swap and nested interaction rollback.

The shared [production-start.json](../test/engine-rust/production-start.json) is synthetic
current-format content used by native tests and native addon comparison. No fixture depends
on official projects. [job-completion.json](../test/engine-rust/job-completion.json) owns the
masked blocked-output world; [completion-tick.json](../test/engine-rust/completion-tick.json)
owns the independent clock/continuation traces. [autonomy-tick.json](../test/engine-rust/autonomy-tick.json)
owns the mixed-phase shadow world; intervals.json owns the native Interval lifecycle
proofs. The Space, Move/Drop, lifecycle/interaction and Order fixtures are also synthetic
current-format worlds shared with native addon comparison. Worker views/explanations,
host saves, cancellation and session close remain TS-owned. Internal identity ordering follows
the shared [gameplay contract](../wiki/_internal/engine/game.md): lexicographic UTF-16 code
units, without locale, normalization, case folding or numeric collation. A shorter equal prefix
sorts first; equal identities retain their original stable order. Rust compares `encode_utf16`
iterators. Job, Interval, query and material ID tie-breaks use
that same comparator. Native ordering has no locale or ASCII admission restriction.
Standalone parity proofs cover core semantics. Platform tests exercise the packaged
Electron utility process and isolation from the canonical TS Worker.

The JSON reader has no separate 127-container cap. Its serde reader retains complete syntax
and trailing-data checks; the shared deep trace admits an 80-group Condition and executes
actual Production and Tick. Focused diagnostics additionally exercised TS-admitted depths
through 512 groups on the native default stack, including engine drop.
This is finite resource evidence, not a promise of unlimited host stack or memory. A lone
UTF-16 surrogate still passes TS strings but cannot be represented by Rust String; the
adapter returns `invalid-message` for JSON that TS admits. This affects TS-admitted Config,
identities, saves and identity tapes, not merely presentation titles. It remains an explicit
transport parity gap alongside the separate TS-owned full Config validation boundary.

## Paired performance benchmark

`argc rust-benchmark` builds the release native addon and a frozen minified Node runner with its source
map for JS profile attribution, then exercises
the current seven authored synthetic benchmark scenarios. Optional case names write a focused
diagnostic under `.out/engine-rust/benchmark/`. The command automatically replaces
[`benchmark/engine.md`](../benchmark/engine.md) only after a successful complete matrix.
`argc rust-benchmark --prepare-only <cases...>` freezes the same current inputs and
artifacts without preflight or timings, writing `prepared.json` instead of a completed report.
The explicitly requested first-results report records the completed subset separately from
incomplete cases, retaining the measured snapshot's hashes. Raw inputs, source/bundle/native addon
hashes, per-step samples, logs and results stay under `.out/engine-rust/benchmark/`.
Each run retains its own frozen bundle and Node-API binary. Vite records the exact
TS/JS/JSON bytes it compiles, including dependencies; pre/post checks bind those modules,
the parent generator/configuration, native source and artifacts to the reported input hash.

The existing TS batched paid setup produces one shared checkpoint. Both measured kernels
resume its exact State and revisions once, with a fresh common identity namespace and
reset common gameplay seed. A separate 1,050-step preflight compares full State, sequences
and ordered events before timing. Two fresh-process repeats reverse TS/Rust order and each
use 350 warmup plus 700 measured steps; final hashes and per-block work/cadence must match.

The TS core timer wraps `advanceRuntimeElapsedFx` with its production MessageChannel
scheduler. The native `apply_measured_json` times the unchanged `Engine.apply` before serializing
the complete Applied snapshot. The full adapter time includes snapshot projection, JSON
serialization and parsing on both sides. Schema checks and diagnostics occur outside the
timer but still allocate and influence later samples; these are core parts of a snapshot
loop, not an isolated Tick algorithm measurement. Processes also acquire the common TS
hydration, so total process times include setup/validation and do not compare backend memory.
Worker/client transport, read-only projections, rendering and host saves are excluded.

`argc rust-profile <run-directory> <scenario> [rust|ts|parity]` samples a frozen backend and
input from a prepared or completed paired run with V8's CPU profiler (Rust by default).
It retains pre/post artifact hashes,
the raw profile and result under `.out/engine-rust/profile/`. The profile includes setup,
warmup, simulation and snapshot processing; interpret named self/inclusive stacks and
unattributed samples separately. Profiled times do not replace an unprofiled paired run.

Commands live in [Argcfile.sh](../Argcfile.sh); see
[development](../wiki/_internal/engineering/development.md#native-rust-engine-shadow).

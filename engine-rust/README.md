# Serakki Rust engine

The Rust core is the independent native implementation of the numeric engine
variant. TypeScript owns authored project admission, presentation and save
production. Native consumes immutable functional Config and a numeric checkpoint;
it retains neither human metadata nor a JS Runtime. Current source uses Board
`{space, position: {x, y}}`. The approved external `{space, cell}` contract and
compiled geometry consumption belong to the next coordinated TS/Rust/C++ cut.

## Ownership

Rust follows `src/<domain>/<kind>/<snake_case>.rs`. Structs, enums, methods and
`Result` retain native grammar; `lib.rs` declares exact public owners. There is
no Effect interpreter or generic backend adapter.

| Owner | Exact entrypoint | Responsibility |
| --- | --- | --- |
| game_worker | [Engine](src/game_worker/service/engine.rs), [Node addon](native-addon/src/lib.rs) | Byte admission, finite command dispatch, preferences and native lifetime |
| game_config | [GameConfig](src/game_config/schema/game_config.rs) | Typed immutable definitions, indexed UID lookup and compiled Conditions/output programs |
| game_runtime | [Runtime](src/game_runtime/service/runtime.rs), [RuntimeItem](src/game_runtime/schema/runtime_item.rs), [admission](src/game_runtime/service/assert_valid.rs) | One canonical checkpoint, unpublished writes and final state/fact publication |
| game_persistence | [Checkpoint](src/game_persistence/schema/checkpoint.rs) | Exact current checkpoint, including RNG, cursor and revisions |
| runtime_identity | [RuntimeIdAllocator](src/runtime_identity/service/runtime_id_allocator.rs) | The one borrowed session cursor, outside world rollback |
| game_random | [WorldRandom](src/game_random/service/world_random.rs) | One outer-write xoshiro128** 1.1 candidate |
| game_start, space | [start](src/game_start/service/start.rs), [resolve](src/space/service/resolve_space_instance.rs), [reset](src/space/service/reset_space.rs), [destroy](src/space/service/destroy_inventories.rs) | Ordered initialization, canonical Space rows, lifetime cleanup and evacuation |
| counter, game_time | [Counter](src/counter/schema/counter.rs), [GameTime](src/game_time/schema/game_time.rs) | Canonical hundredths and four-decimal minutes |
| condition | [evaluator/compiler](src/condition/service/evaluate_condition.rs) | Ordered preflight, pinned reads, iterative boolean evaluation and deciding Rule provenance |
| production_input, production_job | [inputs](src/production_input/service/line_inputs.rs), [start](src/production_job/service/start_line.rs), [completion](src/production_job/service/complete_job.rs) | Disjoint payment, paid work and atomic ready output attempts |
| outcome | [program](src/outcome/schema/outcome_program.rs), [prepare/apply](src/outcome/service/apply_outcome_plan.rs), [attempt](src/outcome/service/attempt_outcome_plan.rs) | Typed immutable output, captured gates/populations, ordered mutations and savepoints |
| item_move, item_placement | [route](src/item_move/fn/read_move_path.rs), [Move](src/item_move/service/apply_move.rs), [geometry](src/item_placement/service/read_geometry.rs) | Local routing, one-step contacts and active Board geometry |
| item_apply_receive, item_interaction | [direct interaction](src/item_apply_receive/service/apply_receive.rs), [branches](src/item_apply_receive/service/apply_interaction.rs), [Drop command](src/item_interaction/service/drop_item.rs) | Exact participants, binding acknowledgement, two-branch atomicity and hold ownership |
| item_schedule, game_tick | [Intervals](src/item_schedule/service/advance_schedules.rs), [Tick](src/game_tick/service/advance_runtime.rs) | Receipt birth, frozen cohorts and all initialized rooms every 100 ms |
| atmosphere, game_event | [Atmosphere](src/atmosphere/service/runtime.rs), [facts](src/game_event/schema/game_event.rs) | Exact-instance transitions and ordered final publication |

## Numeric definitions and identity

Authored functional UIDs are positive `u32`, globally unique across owned
catalog and Item-local definitions. Repeated references are ordinary numeric
values. Display names, descriptions, Artwork and original hint text remain in
the TS catalog; terminal Items contain `itemUid` plus dynamic fields. Config
construction prepares typed Production/Interval/interaction/output programs and
Conditions once. Per-attempt evaluation does not decode JSON or resolve text
UIDs. Missing authored references retain their operation-time typed failure.

Every independently issued Item, Job, Space, revision and hold token uses the
same positive safe-integer namespace (`u64` bounded by `2^53-1`). One checkpoint
`identityCursor` is the last issued value. A write borrows that actual cursor;
rejecting its world candidate keeps consumed IDs. There is no tape, namespace,
string identity table or identity remapping. Autonomous and tie-break ordering
uses ascending numeric identity.

A Space row is `{id, ownerId, creatingDef, activeDef}`. `ownerId: 0` means global;
owned rooms refer to their Item. Rows alone own these bindings: Items contain no
Inventory mirror and State contains no second instance-definition record. Reset
preserves the row ID and creating definition while replacing active definition
and occupants. First resolution issues the Space ID, then each authored occupant
Item/revision, then the owning Item revision; revisiting an existing pair issues
nothing. Startup follows `initialSpaceUids` and Board entry array order exactly.

## Transactions, RNG and cadence

`Runtime::transact` pins an immutable predecessor, creates one private world
candidate and copies the checkpoint's four RNG words. Nested expected blocks
may discard their own world/facts while consuming that same RNG candidate.
Whole-write failure discards world, RNG, sequence and new events, retaining only
issued identities. An accepted draw without another effect still commits RNG
and advances sequence once. A no-draw no-op advances nothing and returns an empty
new event batch. `step(count)` is one outer transaction; a later error rejects
all its inner steps.

World RNG is xoshiro128** 1.1 with explicit wrapping `u32` operations and
`nextFloat = nextU32 / 2^32`. Its four stored words may contain zero but cannot be
all zero. There are no composed string seeds, per-Job streams or pulse/interaction
ordinals. Chance 0/1, singleton quantities and singleton selections draw nothing.
Zero eligible weighted alternatives produce an accepted empty table; one eligible
alternative needs no choice draw. Global operation order therefore affects future
random results, including accepted Tick attempts that blocked their child output.

Snapshots share immutable Item/Job arrays and payloads through single-threaded
`Rc`. Actual writers detach their addressed payload. Canonical Counter values
use integer hundredths; GameTime uses ten-thousandths of a minute, with JS
half-toward-positive-infinity rounding and positive zero. Domain admission checks
raw bounds before rounding. Saturation, missing Counter deltas and zero deltas
preserve unchanged receipts and consume no revision.

A paid start resolves gates/input, creates work and consumes materials without
executing output. Completion prepares against the pinned pre-output snapshot;
expected placement refusal keeps the ready paid Job. Invalid data rejects the
whole parent write. Material allocation is disjoint and uses Chebyshev distance,
row, column and numeric ID preference. Retiring paid material destroys its owned
Space subtree without refund or lifecycle output.

Each 100 ms step advances the clock, freezes Job continuation after that clock,
credits work and attempts captured ready Jobs by numeric ID. Intervals then run
from step-start membership, followed by Atmosphere progress for step-start Space
rows. Every initialized room runs; no bucket policy or rotation cursor remains.
New Jobs/Items wait until the next inner step. An Interval receipt retains only
its UID remainder. Its immutable map identity, not equal values, proves it earned
this step; movement/value copies preserve that identity and fresh creation does
not. All sibling clocks advance before due authored attempts.

Conditions separate author definition, captured Self, pinned facts and context.
Reference/context preflight precedes boolean short circuiting; missing numeric
Counters disable the whole Condition before AND/OR/NOT. Explanation returns
`hasHint` and `conditionUid/ruleSetUid/ruleIndex`, never authored hint text.
Interactions prepare both branches before either executes, acknowledge their
binding through a revision, and reject if an earlier branch retires the later
subject. Move re-queries live local candidates; each table admits at most 128
direct Moves. Apply/Receive branches exclude Move. Drop placement never invokes
an addressed occupant's interaction.

Holds are exact transient ownership. Refused player Drop releases its owned
hold while discarding attempted gameplay. A full resume checkpoint may retain
holds; the ordinary TS save producer strips them explicitly. Restore preserves
all saved revisions, RNG and cursor without minting replacements. Admission
rejects cross-role ID collisions, missing definitions, invalid receipts and a
started world without its canonical global home; it does not repair them.

## Native byte boundary and evidence

The addon exports synchronous `NativeEngine(input: Uint8Array)` with
`command(input)`, `snapshot()`, `diagnostics()` and `free()`. Inputs are borrowed
only during the callback. Each returned byte array is an independent JS-owned
copy of a reusable native producer buffer, valid after subsequent calls/free.
The current codec is UTF-8 JSON numeric data, not a packed-binary performance
claim.

`command` returns `{sequence, identityCursor, outcome, events, coreMs?}`. Success
contains the direct domain result, with `null` for void; it includes no complete
State. `snapshot()` explicitly returns `{sequence, identityCursor, random, state}`.
Core timing begins after byte/request admission and ends before encoding/copy.
Malformed UTF-8/JSON and wrong JS argument types throw synchronously; valid JSON
with an invalid operation payload returns a typed error outcome. Parser source
text is never copied into public diagnostics. Diagnostics currently exposes
Rust counts, not C++ profiling samples.

The owning native suite is under [test/engine-rust](../test/engine-rust). It covers
write/identity/RNG rollback, actual byte admission, startup/restore, three distinct
Condition snapshots, nested deciding witnesses, paid work, frozen Tick cohorts,
Interval receipt birth, recursive cleanup, late interaction rollback, holds,
Move geometry/contact bounds, Drop capacity and exact Self lifetime. Shared JSON
fixtures contain current numeric `{config, checkpoint}` only; a test producer
projects their full authored Config into functional native input without legacy
ID/schema conversion.

These native proofs do not establish the still-coordinated TS runner/application
port or complete three-engine parity. Root owns continuous shared traces and
cross-engine evidence. The historical performance report remains
[benchmark/engine.md](../benchmark/engine.md); measurements from the legacy
contract are not performance evidence for this numeric variant. Commands live
only in [Argcfile.sh](../Argcfile.sh): `argc rust-format --native-only`,
`argc rust-test [suites...]`, `argc rust-build` and `argc rust-check`.

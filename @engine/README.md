# Serakki engine

The canonical C++23 implementation owns one private World, scoped page
transactions, compiled execution and work-driven indexes. Performance numbers live
in the single [`benchmark/engine.md`](../benchmark/engine.md) report.

## Local build

Run within this directory on macOS arm64 with Xcode Command Line Tools and mise.
[`mise.toml`](mise.toml) pins xmake. Xmake's built-in Xcode toolchain uses the
selected Apple compiler, SDK and C++ runtime together, targeting macOS 14 or
later. The engine builds independently of the other repository modules and
needs no npm installation.

```bash
mise trust
mise install github:xmake-io/xmake
mise run build-macos
mise run test
mise run test-sanitize
```

From the repository root, use `mise -C @engine run build-macos` or
`mise -C @engine run test`. [`xmake.lua`](xmake.lua) owns the static engine target,
its existing native tests and the pinned Boost header dependency. Xmake handles
dependency installation, incremental compilation and test execution.

Release artifacts go under `.out/release/`. AddressSanitizer and
UndefinedBehaviorSanitizer use a separate debug build under `.out/sanitize/`.
Both configurations keep their generated state under `.out/`.

`mise run clangd` configures the native Mac target and uses xmake's built-in
exporter to write `.out/clangd/compile_commands.json`, including the engine tests.
The local [`.clangd`](.clangd) selects it for editor indexing. Run
`mise -C @engine run clangd` from the repository root; regenerate after changing
sources, dependencies or compiler flags.

To cross-compile Windows x64 on the same Apple Silicon Mac, run
`mise run build-win` (or `mise -C @engine run build-win` from the root).
Its task pins LLVM 23.1.5 and delegates SDK preparation to `sdk-win`, which
uses xwin 0.6.5 to install Windows SDK 10.0.22621 and MSVC CRT 14.44.17.14 under
`.out/windows-sdk/`. Downloads stay in `.out/windows-cache/`.
The built-in LLVM toolchain targets `x86_64-pc-windows-msvc` with the static CRT
and emits `.out/release/windows/x64/release/engine.lib`.
Boost contributes portable headers installed by its host Xcode/CMake recipe;
the engine itself is compiled entirely for Windows. Windows configuration stays
in `.out/config/windows/`, separately from the native Mac and sanitizer builds.
Executing Windows tests remains a separate Windows-host validation step.
`mise run build` runs `build-macos` followed by `build-win`.

The core uses C++23 and the established flat native grammar:
`src/<semantic-domain>/<kind>/<snake_case>.hpp/.cpp`, concrete structs, methods,
RAII and closed variants. The implementation owns storage, transactions,
catalogue, domain execution and the byte boundary independently.
The [Node-API addon](../@napi/README.md) and [WASM reactor](../@wasm/README.md)
compile or link this core at their respective host boundaries.

`space`, `work` and `atmosphere` own their small typed saved receipts. They
are consumed by complete `world_admission`, canonical `world` storage and the
`wire` byte projection. `movement` owns routing and interaction command/results;
`production` owns paid-work admission and material allocation; `outcome` owns
immutable selection and concrete application; `simulation` owns fixed-step phase
order. `session` binds these concrete owners and owns command commit/publication.
These native semantic roots use the same flat grammar and introduce no backend
adapter or second runtime state.

`game_view` owns native Board, Detail, Line, material, interaction-preview and
focused Studio query values. `session` also owns the finite presentation selection,
terminal Detail capture, one interaction lease and bounded cosmetic/navigation
receipts. Query and control calls use one pinned read fence and never dispatch
a trial gameplay command, advance RNG/identity or clear the previous command's
receipts. Preview shares the pure movement classifier with execution. Native UI
commands recheck physical identity and live controls after the common server's
one-time UI-origin admission; later panel or Space navigation cannot revoke them.
Line start and Job cancellation admit their wire fields at the session boundary.
UI and tool calls then share typed operations on exact Item, recipe and Job
handles. Detail Line facts and pending presentation hints keep typed values
until the reply is projected.
The SKB2 input index borrows one message and validates the complete byte sequence
before exposing fields. Catalog lowering and checkpoint admission consume that view
into typed storage. Commands read their fields at the session boundary. Engine
projections and typed failure records write directly into reusable SKB2 response bytes.
JavaScript binds static authored text. `snapshot()` reads an exact checkpoint with live
Item holds. The `checkpoint.save` query takes an empty payload and returns the same
checkpoint with transient holds omitted during encoding. Both reads preserve the live World.
A successful `simulation.advance` returns the elapsed simulation milliseconds as its SKB2 result.

## Required result

The public native byte protocol retains Config/preferences/new/restore admission,
`command`, pinned `query`, finite ephemeral `control`, explicit `snapshot`, diagnostics
and idempotent `free`. Gameplay,
ordered replies, checkpoints, negative zero, expected errors and their precedence,
RNG, issued identities and publication must match the reference.

The addon declares `wireFormat: "serakki-binary-2"`. Configuration, constructor
input, commands, command replies, snapshots, diagnostics and explicit inspection
all use this one binary protocol. A binding selects its encoder and decoder once;
malformed bytes are rejected without another format attempt. No other native transport format is admitted.

SKB2 starts with the little-endian `SKB2` magic and one explicit payload kind.
Kind 0 contains tagged values (null, boolean, finite float64, UTF-8 string, array,
ordered object); kind 1 contains the compact command receipt and its optional
core clock. Both belong to the same codec. Object fields with undefined values
are omitted on input; undefined array entries, accessors, cycles and unsupported
objects are rejected. Negative zero, string BOMs and own `__proto__` keys retain
their values. Readers validate complete consumption, lengths, tags and UTF-8;
no partial reply escapes a failed decode.

A command, query or control carries its explicit numeric `op` in a kind-0
object with its `payload`. The existing SKB2 number encoding is float64.
[C++](src/wire/schema/skb2.hpp) and [Worker](../@game/src/engine-worker/constant/Skb2.ts)
assign disjoint codes to the three channels. Unknown codes and codes from another
channel are rejected. The public UI protocol and authored content use semantic names.

The Node-API host copies every response into JavaScript-owned bytes before
reusing retained native output capacity. Constructor and transport admission
Failures attach one SKB2 `nativeError` buffer to the thrown Error. The stable
unsigned 32-bit error code identifies a family in the upper word and the exact
failure in the lower word. Failures with deciding references use
`[code, [fieldId, value], ...]` in both command replies and `nativeError`.
For example, `[0x00060002, [1, 42]]` identifies a missing runtime Item. The
[native IDs](src/game_error/error/failure.hpp) and [Worker IDs](../@game/src/engine-worker/constant/Skb2.ts)
are explicit. Code-only errors, structured interaction details and world admission
issues use their `{ code, ... }` objects. Exceptions created by this native host
expose the same numeric `code` and an empty message. Preexisting
JavaScript exceptions and V8 receiver guards retain their own identity. Human
text for gameplay errors belongs to the consumer that presents the error. `inspectWorld` runs complete
canonical admission and independent index inspection only when explicitly called;
ordinary diagnostics expose storage and optional command-only profiling, not an
implicit world scan.

Performance is whole-command CPU cost, including rollback, receipt projection and
maintenance. RAM is secondary. The target is predictable growth with actual work,
Item population and Space population; a slower small world is acceptable only
with a concrete improvement at larger sizes. Fewer allocations or copied bytes
are evidence about work, not proof of faster execution.

## Adding persisted World state

A new canonical World record (like a Job, hold or schedule) touches, in order:

1. Columns and closed writers in [`world/service/world.hpp`](src/world/service/world.hpp), inside the undo boundary.
2. The checkpoint image [`world_admission/schema/world_image.hpp`](src/world_admission/schema/world_image.hpp), its import [`world/service/import_world.cpp`](src/world/service/import_world.cpp) and admission rules [`world_admission/service/world_admission.cpp`](src/world_admission/service/world_admission.cpp).
3. The byte boundary: [`wire/service/world_encoding.cpp`](src/wire/service/world_encoding.cpp), [`write_values.cpp`](src/wire/service/write_values.cpp), [`binary_reply.cpp`](src/wire/service/binary_reply.cpp), [`wire_input.cpp`](src/wire/service/wire_input.cpp) and [`wire/schema/skb2.hpp`](src/wire/schema/skb2.hpp).
4. The TypeScript mirror: [`Skb2.ts`](../@game/src/engine-worker/constant/Skb2.ts), [`decodeEngineMessageFn.ts`](../@game/src/engine-worker/fn/decodeEngineMessageFn.ts), and the save shape in [`StateSchema.ts`](../@game/src/game-persistence/schema/StateSchema.ts) / [`CheckpointSchema.ts`](../@game/src/game-persistence/schema/CheckpointSchema.ts).
5. An import and admission proof in [`test/import.cpp`](test/import.cpp). Pre-stable saves need no migration ([version.md](../wiki/_internal/engineering/version.md)).

## Ownership and flow

```mermaid
flowchart LR
  C[Immutable compiled Catalog] --> P[Admit and plan]
  W[Canonical World columns and local indexes] --> V[Pinned operation read fence]
  V --> P
  P --> M[Closed semantic writers]
  M --> W
  M --> F[Command receipt arena]
  F --> E[Project committed receipts]
  W --> E
  E --> K[Commit sequence and outer RNG]
```

There is one canonical World. Engine code never exposes arbitrary mutable State
or a native callback that can write arbitrary fields. Its semantic writers own
their invariants and update canonical values and derived indexes together.
Input and checkpoint admission perform complete validation. Native diagnostics
and differential validation may independently inspect the complete World.
Normal command settlement must not substitute a repeated whole-world scan for
ownership: every invariant must have a named writer and an explicit proof.

Immutable Catalog certificates describe only whether default Counter and timer
receipts, or an initial Board, satisfy checkpoint invariants. They neither admit
deferred operands early nor certify executable Conditions, Outcomes or recipes.
Ordinary closed writers preserve admitted state locally. A provisional birth or
environment/audio write that may violate checkpoint admission records a sticky
World obligation in the caller's undo boundary. Final command settlement then
validates the complete candidate once, after later effects have had their normal
opportunity to repair it. Retiring or repairing the original cause cannot clear
that obligation. It clears only after successful complete admission and affected
Board index reconstruction. A clean command reads this flag without projecting
the whole world. Explicit `inspectWorld` independently checks all canonical rows
and indexes.

This changes the internal native API, not the shipped gameplay or byte contract.
Native callers use finite commands and explicit checkpoint operations. World
mutation remains inside the closed semantic writers described here.

## Data representation

- Authored UIDs remain positive u32 values. The immutable Catalog lowers them to
  dense storage indexes; those indexes are not independently issued identities.
- One positive safe-53 session cursor issues Item, Job, revision, hold and Space
  identities. It lives outside World rollback and never recycles identities.
- Physical slots have generations and may recycle. Runtime ID indexes resolve
  exact live slots; a stale generation cannot address a successor.
- Item fields are separate typed columns according to read/write lifetime.
  Definition, location, hold and revision do not force one another's page copies.
  Full Item objects are explicit projections, not another runtime cache.
- Counter programs address compiled Counter catalogue slots. Counter membership,
  values and mostly stable bounds have distinct owners. Lazy column pages and
  presence bits allow direct access without allocating by the largest authored
  UID. Missing versus explicitly empty sets remain observable checkpoint data.
- Every Board owns its grid, occupancy words and ordered live Item handles.
  Local creation, movement and retirement update only affected Boards. Global
  queries use an explicit global live-order cursor; local queries do not scan
  unrelated Spaces.
- Inventory bindings index the exact owner and creating definition. Destruction
  follows actual owned-room edges. Reset preserves the instance binding and ID.
- Canonical order is independent of physical slot reuse. Live masks and cursors
  avoid requiring a dense ordinal API throughout the execution model.
  Compaction is an explicit measured policy, not mandatory end-of-tick work.

No cache or index owns a second Item payload. Snapshot membership, geometry and
payload must always refer to the same observation boundary.

## Transactions and pinned observations

The memory model has a direct current-page directory and stable page metadata.
A scoped guard owns a reusable stable lane and generation. The lane owns one
direct Saved table indexed by PageKey and a reusable touched-key list. Its first
write retains that page in its Saved entry; a generation match also represents a
legitimate null before-image for a page born after the guard. A read capability
checks its lane lifetime and selects Saved directly, or the current page when no
write followed the fence. It never traverses a history or moves a capability
when a table grows.

Reopening an existing lane is O(1) and does not initialize or copy a World-sized
directory. Reaching a new maximum nesting depth initializes O(P) Saved entries,
where P is the published PageKey high-water. Page birth extends every retained
lane before publishing the key: O(L) amortized work for L retained lanes, with
occasional geometric Saved-table copies. Saved storage is O(P × L), including
free lanes. This deliberate dense layout favors repeated reads and stable warm
scopes; one-off deep nesting increases later page-birth work. Closing and rollback
still visit only the actual touched pages and allocate nothing.

Closed writers change related values inside their caller's undo boundary;
allocation failure unwinds that boundary. A page already private to the current
write boundary can be updated in
place. A page visible to a live read fence or needed as a savepoint before-image
must retain its old value and acquire a new version.

Savepoints and read fences share this first-write ownership mechanism. Every
active ancestor undo guard captures its own first before-image during a child
write, so child commit only releases its own touched list. It performs no journal
merge or allocation. Rollback restores the child's before-images without
allocation. Small observation scalars, including scheduling credit/frontier,
belong to the same guard. A cached guard-open stamp avoids repeatedly probing
all guards on a page already private to the same scopes. Closing a guard removes
requirements and does not invalidate that fast path. No speculative branch can
publish a mutable alias into its parent.

Read fences are internal, scoped and cannot escape a rejected savepoint. The
byte API returns independently owned data. Terminal receipts own their exact
captured values through encoding; they do not retain a complete historical World.

Routing borrows a `RouteRead` from one live lvalue WorldRead. It resolves the
source, physical Board and immutable definitions once, then reads endpoint facts
through that same observation. An indexed nonempty Board materializes its entire
64-word occupancy page; the view may borrow that page, never an absent Column's
single default row. Provisional Boards still use every actual row, including
duplicates and wide coordinates. The view and its Item facts expire before any
World write or guard transition; only the owned Step and previous location leave
the read-only routing block. This is a lexical read capability, not an invalidated
cache or a second Board payload.

An outer replay retains one outer rollback before-image per touched page, the
current version and versions actually visible to active operation fences.
Publication proves before-membership from the command-start identity cursor and
closed exact-live receipt producers. The core cannot import, resurrect or rewrite
an Item identity during a command. Final membership uses the current exact ID
index. Publication therefore needs neither an ID-index before-read nor retained
body, Counter and timer versions. Version selection never scans earlier replay
steps.

Reclamation follows actual reader and journal ownership. It may inspect touched
page histories at scope boundaries; it must not introduce a whole-world sweep per
operation. Allocation failure preserves the enclosing rollback boundary.

## Entropy, identities and publication

One inline world RNG is copied into the outer command once. Accepted nested
blocked attempts retain their draws. Failure of the complete command discards
the outer RNG candidate. Session identity issuance never rolls back.

Mutation provenance is explicit: restoring equal final values does not erase an
accepted write. Publish only after domain settlement and event projection, with
the same sequence overflow, no-op and draw-only semantics as the reference.

## Receipt production

One command owns reusable blocks of uninitialized receipt storage. Only live
values are constructed and destroyed. Nested scopes mark this arena and rollback
their suffixes; they do not allocate and append a separate vector per child.

Producers reserve a stable prefix slot before nested work when a preceding event
is needed. Success fills that slot; rejection discards it with its scope. This
avoids inserting into an accumulated receipt sequence. Reservations are private
receipt positions, not gameplay identities.

For receipts produced by exact live writers, an Item ID at or below the
command-start cursor proves initial membership; the comparison alone is not a
general membership API. Final Item, Job and placement eligibility reads the
current exact indexes, and grouped Job settlement uses the whole command receipt.
Projection does not rebuild a complete placement or identity hashset for a small
receipt. Removed terminal values and Counter-transfer source values share one
exact capture when their semantic boundary is the same.

## Compiled execution

The Catalog owns dense references, selectors, Condition instructions, Outcome
instructions, timer addresses and the admission schedule for deferred operands.
It preserves authored ordering and error precedence. Compilation must not reject
an operand that the public contract deliberately admits until its operation runs.

An operation reads a pinned observation, resolves/admit/plans in domain order,
then applies through semantic writers. Random selection remains in its prescribed
preparation order. Counter prerequisites are admitted before Condition boolean
evaluation. Material eligibility, payment and cleanup retain their existing owners.
Pure Counter packets may apply directly only after all required admission settles.

There is no generic backend adapter, fallback to the original engine, registry of
runtime handlers or Effect interpreter in this implementation.

## Fixed-step scheduling

Every accepted step advances the complete initialized world by exactly 100 ms.
The scheduler does not rotate rooms, parallelize world mutation or grant catch-up.

Intervals use absolute deadlines on an internal elapsed timeline, independent of
cyclic authored GameTime. A per-step owner frontier preserves pre-credit and
post-credit terminal phases. The ready cohort merges due owners with owners
carrying a deferred static-header fault, in exact runtime identity order. Header
classification decodes UID, period and Available operands without resolving
Condition references or inspecting bodies. Valid nondue timers need no first
visit. A fault is raised only when its still-live owner reaches its eligible
turn, including a held owner. Birth fences exclude newly
created/replaced timer maps from same-step eligibility. Due leaves retain their
authored order and old snapshot rules.

Unconditional paid Jobs may derive remaining work from a deadline. Conditional
Jobs evaluate Run while in the frozen step-start Job order before credit and
completion. Ready blocked Jobs retry normally; completion and newly born work
retain their original eligibility boundaries. Job lookup does not repeatedly scan
the complete Job population.

Each Job/timer agenda retains exact live membership and owner locators throughout
the step. Discovery prunes future heap subtrees without changing their entries.
Sparse cohorts repair individual deadline changes in place; dense cohorts defer
heap order while preserving locators, then repair once before `finish_step`
publishes the settled boundary. The mode flags, entries and locators share the
same undo scope, so a refused child or outer rollback restores a coherent agenda.

Atmosphere progress uses the same fixed-step meaning and step-start instance
eligibility, with an active transition owner. A transition started on an old
Space earns that same step; a newly initialized Space does not. Preserve an
admitted fractional elapsed value until its first ordinary add-and-round credit.
Gameplay Time assignments do not advance scheduling time, work or atmosphere
progress.

## Proof and acceptance

Keep the current native semantic proofs, including portable
numeric/RNG/identity, sparse authored-ID and Pattern edge/occurrence proofs with
their owners. Native proofs target memory, rollback and
lifecycle risks, not source spelling or test-count growth.
[`test/`](test) owns the C++ transaction, wire and checkpoint proofs
run by `mise run test` here or `mise -C @engine run test` at the repository root.
The Node-API, Worker and WASM host checks belong to their respective modules. Native benchmarks measure
one frozen post-setup checkpoint per scenario. Whole SKB2 call cost is primary.
Addon load and instance creation are separate startup observations.
[`tool/benchmark`](../tool/benchmark/README.md) owns native measurements and their
mise tasks.

Within each comparison, freeze common inputs, kernels, cadence, toolchain and
byte boundary. Coordinate exclusive CPU ownership for timing and profiling.
Report P50/P95/P99/MAX, mean, count above 100 ms and measured regressions; include
homogeneous scaling with actual Item/work counts. Numeric comparisons
belong only in `benchmark/engine.md`; build outputs and prepared dependencies
remain ordinary local build data. No production or platform adoption follows
automatically from a native benchmark.

## Closed construction boundary

`Catalog` owns immutable admitted definitions and deferred operand/fault sites.
`WorldRead` observes one guard, including ID membership, slot generation, local
and global order, geometry, containment, Counter membership and scheduling
credit. Operation facts, captured Self and pre-effect context are separate
explicit observations when gameplay requires them.

`CommandScope` owns outer undo, candidate RNG and receipt marks. Nested
savepoints retain already issued identities and accepted blocked-attempt draws.
`SelectedPlan` owns ordered preparation results; it does not move application
admission before destination initialization, identity issuance or earlier leaves.
Concrete writers alone create/retire/relocate Items, write/transfer Counters,
start/cancel/settle work, initialize/reset/destroy Spaces, navigate and select
clock/environment/audio. A complete inspector remains independent of indexes.

Writer obligations include shared-role identity uniqueness, acyclic containment
(including relocation into descendant Inventories), exact live occupancy and
active geometry, stable Space address/binding, actual Counter bounds/presence,
paid Job ownership/time, exact timer membership/phase, navigation/home/history,
environment/playlist validity and atomic publication. Logical death immediately
removes every live query/index/agenda edge; physical reclamation follows guards
and owned terminal receipts. All source/target indexes change in the same undo
scope. The construction proof is incomplete until every writer path and rollback
path has independent focused evidence.

The standalone native exception to immutable whole-world candidate rebuilding is
recorded in [architecture.md](../wiki/_internal/engineering/architecture.md#runtime).
It applies only to this closed World. TS APIs and their existing validation
guarantees remain independently owned.

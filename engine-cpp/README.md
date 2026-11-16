# Serakki C++ engine

This independent C++23 engine follows the shared TypeScript/native Rust gameplay
contract: numeric project UIDs, separate session identities, one world RNG and
sequential all-room steps. Differential proofs cover 328 operations and 4,200
world steps. [The performance report](../benchmark/engine.md) records the exact
parity, safety and host-validation scope, accepted/rejected measurements and
remaining platform limits.

## Approved scope and ownership

Marek's 2026-11-14 decision authorizes the existing flat semantic ownership in
C++: `src/<domain>/<kind>/<snake_case>.hpp/.cpp`. Native structs, classes, methods,
RAII, exceptions at admission boundaries and closed result variants retain C++
grammar. There is no Effect interpreter, umbrella runtime, generic backend
framework or forwarding barrel. Public headers name exact domain contracts;
single-owner helpers stay in their implementation file. Tests belong to
`test/engine-cpp/`, outside production source.

The core is single-threaded and sequential. It has no speculative execution,
worker pool, conflict tracking or parallel mutation infrastructure. Every 100 ms
step advances all initialized step-start Space instances, with the same global
phase and identity order as TS/Rust. Newly born work retains next-step eligibility.
State, ordered facts, results/errors, gameplay draws and externally issued
identities must match the reference. Identity issuance stays outside rollback;
gameplay entropy stays inside it. Canonical assignment follows settled validation.

Outcome compilation marks a nonempty pure Counter Sequence without leaf gates.
After the held and timer-Available guards, every leaf completes shared Self, UID,
catalog and delta admission before any write or revision is issued. Only then
come the live-origin/owner checks and author-ordered Counter writes; deltas and
facts remain separate. The Counter writer leaves id/uid, hold, Space and slot
stable, so expected refusal can only precede the first write. Later exceptions
reach the enclosing command's rollback boundary. Both preparation/application
profiling scopes count the same leaves as the ordinary table. Other program
shapes keep their table and savepoint. Shape classification evaluates no dynamic
gate and admits no deferred Counter operands during Config preparation.

macOS arm64 is the initial implementation, profiling and optimization platform.
Windows remains a later portability target. Linux builds and tuning are outside
this implementation's scope. Tool versions belong to `mise.toml`; executable
repository operations belong only to `Argcfile.sh`.

## Native host

[`native-addon/addon.cpp`](native-addon/addon.cpp) is the exact Node-API entrypoint
for this implementation. This narrow native boundary uses the stable C Node-API 8
surface from the pinned local Node installation; it introduces no addon framework
or gameplay policy. One `NativeEngine` owns one sequential core on its Node event
loop. Tagged receivers prevent foreign objects from being unwrapped, `free()` is
idempotent, and environment/instance finalization releases native ownership.

`argc cpp-native-build` prepares
`.out/engine-cpp/native/serakki-engine.node` on macOS arm64. Its
`--adapter-only` flag checks the host boundary without linking or publishing a
loadable addon. The `cpp-shadow` trace entrypoint and shared benchmark producer
consume the current numeric contract; historical recorded/string-identity corpus
success does not certify that contract.

The module exports `NativeEngine`. Its constructor takes one `Uint8Array` of
UTF-8 JSON containing functional numeric Config, preferences and either
`initial: {kind: "new", random: [u32,u32,u32,u32]}` or
`initial: {kind: "restore", checkpoint}`. Optional diagnostics select `off`,
`aggregate` or bounded `trace`. The four methods are `command(Uint8Array)`,
`snapshot()`, `diagnostics()` and `free()`. There is no string, recorded-identity,
identity-tape or separate session-hydration API.

Inputs borrow ordinary ArrayBuffer-backed Uint8Array memory only during the
synchronous callback; offsets and lengths are honored. Wrong JS argument types,
detached/shared buffers, malformed UTF-8 and JSON syntax reject before core work.
The callback returns independently JS-owned Uint8Array bytes. Retaining a result
across later calls or `free()` is safe. Commands return sequence, identity cursor,
ordered events and an ok/error outcome; void results are `null`. They do not
serialize full State. `snapshot()` explicitly captures sequence, cursor, the four
world RNG words and dynamic State for persistence or parity.

An optional command `measure` flag times core execution after byte/JSON admission
and before output encoding. Normal commands read no timer. Results retain their
endpoint snapshots and Config until encoding finishes. Native exceptions are
contained at callbacks; admission errors use closed diagnostics rather than raw
parser input. Valid JSON with an invalid command receives the domain error
outcome. Gameplay rejection rolls back the candidate world and RNG, while issued
session IDs remain consumed.

`game_json/service/json_output.hpp` owns one concrete byte buffer and reusable
DOM/record cursor scratch per native instance. Typed State, terminal Item, event
and Applied writers append directly to it. Their existing DOM APIs cross the
named wire-to-captured-DOM boundary using the same field policy; ordinary addon
output builds no complete State/events DOM or measured outer-envelope DOM.
Counter and location projections are shared with cold result writers. Small
operation outcomes and diagnostics remain cold ordered JSON values and stream
through an iterative walker. Dynamic Item projections contain `itemUid` and
runtime fields; presentation metadata stays outside the native Config.

The Node byte-result creation copies completed bytes before buffer reuse. The
snapshot/event/Config owners remain alive through that copy. `free()` releases
buffer capacity with its original allocator. Diagnostics `output` fields describe
the last completed response's bytes, capacity and actual byte-buffer growths;
they do not include their own unfinished response. Output memory accounting is
separate from Runtime pool counters. JSON tags and diagnostics use closed text;
authored UID strings and human hints are not an engine transport vocabulary.

Native builds compare input hashes before and after compilation and stage outputs
until that comparison succeeds. This includes authored sources/headers, regression
fixtures, vendored headers, build/tool declarations, selected compiler/runtime
headers and executable tool identities. A changed input rejects the candidate
before publication or execution; each output directory also has one build owner.
The before/after manifests live beside its artifacts under `.out/engine-cpp/`.
The macOS SDK C++ headers and system libc++ remain one ABI pair. Windows packaging
is a later target; this entrypoint adds no Linux build or platform tuning.

C++ core and addon builds use ThinLTO by default. `SERAKKI_CPP_LTO=off` selects
the explicit Off comparison mode; `SERAKKI_CPP_LTO=thin` selects Thin explicitly.
Thin compilation adds `-flto=thin`; pinned Clang selects its
matching `libLTO.dylib` for Apple ld. Final Thin links retain their generated Mach-O
objects under the owning output's `lto/` directory with `-object_path_lto`.
The build guard includes the selected mode, plugin, linker and debug-tool
identities. `argc cpp-lto-probe` verifies the compiler/linker pair.
`argc cpp-lto-benchmark off|thin` (default `thin`) measures a previously frozen artifact on the
common `small-world` case after validating its inputs and artifact hash. Build,
parity checks and artifact staging finish before a coordinated CPU quiet window;
the experiment makes no performance claim from compilation or link time.

Core and full addon builds create a paired `engine-tests.dSYM` or
`serakki-engine.node.dSYM` before candidate cleanup and publication, in both Off
and Thin modes. Pinned LLVM `dsymutil` resolves the objects while they still exist;
missing-debug warnings reject publication. The companion must have the artifact's
arm64 UUID and nonempty source DWARF/line sections. Its sibling `.debug.json`
binds the native hash, dSYM files, retained Thin objects and guarded build-input
digest. Test objects and the addon object have explicit retained paths, rather
than relying on Clang's deleted link temporaries.

Candidate objects and input manifests stay separate from the published pair until
debug and source validation pass. Adapter-only compilation writes its own object
and manifests without replacing a full module's provenance. Publication replaces
the dSYM, native image and other outputs sequentially, with `.debug.json` last as
the completion marker. Consumers must check its UUID and file hashes; publication
is not an atomic multi-file replacement. Raw debug-map paths can describe the link
staging location; the final dSYM owns the resolved source information.

Source symbolication needs the native artifact, matching dSYM and source revision.
The full provenance bundle checked below also includes `.debug.json`,
`build-inputs.before.json`, `build-inputs.after.json` and, for Thin mode, the
retained `lto/` tree. Freeze that complete set together when keeping a verifiable
profiling artifact. Later builds replace current output objects; the paired dSYM
is independent of those mutable archive/object paths. Actual line lookup and
optimized inline attribution require the matching dSYM and source revision, not
function names or `-g` alone. The companion adds no gameplay or transport behavior
and establishes no performance result.

`argc cpp-debug-check [manifest]` verifies a current or frozen pair, defaulting to
the native addon's debug manifest. It checks actual native/dSYM UUIDs, every
declared file hash and the matching before/after build-input digest. This checks
the frozen artifact's provenance; it does not require that its old source/SDK
remain current. The build also checks the candidate pair before publication.

`argc cpp-symbolize <manifest> <addresses...>` accepts only the generated
`serakki-engine.node` addon manifest; core executable manifests are rejected.
It uses the public debug check, pins the exact manifest through validation and
lookup, and rejects an active build. Pinned LLVM resolves addon module-relative
hexadecimal PCs to functions, source lines and inline callers. This addon has a
zero image base; the command does not relocate nonzero-base Mach-O executables.
It never loads the engine or rebuilds anything:

```sh
mise exec -- argc cpp-symbolize .out/engine-cpp/native/serakki-engine.node.debug.json 0x95ce3
```

Use offsets from that exact image. For a captured runtime PC, subtract its recorded
image load address first; for example, `0x10448dce3 - 0x1043f8000 = 0x95ce3`
in the frozen `438ec6d5…` image. Absolute ASLR addresses belong to the recording,
not another process. LLVM resolves this image's valid DWARF5 even when Apple
`atos` reports a DWARF bounds error. This command supplies offline line inspection;
it does not establish that Instruments can display those source lines itself.

### Ultra profiling

`mise exec -- argc cpp-profile-prepare [addon]` freezes the named `ultra-64`
workload and one existing verified native/dSYM/LTO pair, without rebuilding the
engine or running the three-backend timing matrix. Its producer is owned by
[`serakki-utils`](../src/serakki-utils/README.md). The printed run directory feeds
`mise exec -- argc cpp-profile --mode timing --steps 100 <run>`; `witness`,
`aggregate`, `time` and `counters` select population snapshots, inclusive operation
clocks, native Time Profiler and the installed CPU Counters template respectively.
Normal benchmark cadence and baselines remain separate. Prepared input/kernel/map
and native identities are checked before launch; exact bytes, Node and command
provenance are retained before/after the finite run.

Sampling attribution must restrict target PID, matching image UUID and measured
command windows. Symbolize relative PCs through `cpp-symbolize` when Apple's DWARF
reader cannot resolve this image. Aggregate parents overlap; the serialization
operation currently has no hook, so a zero there is not a zero serialization cost.
Cache-hit rates require actual hardware events and valid access denominators;
Time Profiler or allocation counts alone cannot establish them. Raw recordings
belong in `.out/`, and [`benchmark/engine.md`](../benchmark/engine.md) owns findings.

## Memory and data

Immutable prepared Config owns functional authored programs and numeric
definition identities. AuthorUID is a direct positive u32 word, with zero reserved
for absence. Sparse supplied UIDs use bounded lookup indexes, never arrays sized
by the maximum UID. No definition vocabulary or raw authored Item JSON survives
preparation. Condition instructions retain a hint-presence flag and numeric
witness provenance; the original human hint belongs to the host catalog.

One session allocator issues Item, Job, revision, hold and Space identities from
one positive safe-53 u64 cursor. IDs never recycle; rollback does not rewind the
cursor. Restore admits globally unique independently issued live roles, a cursor
at least as large as those values, and the initialized global home of a started
world. Revisions and optional resume holds remain exact checkpoint data. Every
Runtime snapshot retains its immutable Config and memory owners. Captured Self
receipt ranges use their explicit subject snapshot, separately from pinned query
facts and context geometry/Atmosphere.

One inline 16-byte xoshiro128** 1.1 stream belongs to the committed world. An outer
write copies its four words once. Accepted nested blocked attempts retain their
draws; failure of the complete write discards its RNG candidate. Accepted
draw-only work advances the publication sequence, while a no-draw no-op does not.
Job/Interval/interaction/Move seeds, per-item random ordinals and ISAAC are absent.

Canonical Space rows contain instance ID, owner, creating definition and active
definition. Inventory ownership derives from those rows; Items retain no second
binding map. Reset preserves row identity/owner/creating definition. Startup
follows the authored initial-Space array, issuing each Space before its cell
Items and revisions. Owned-room initialization acknowledges its owner after the
contents; resolving an existing pair issues nothing.

Precomputed TS topology and compact runtime positions are separate decisions.
All three runtimes retain x/y; no runtime-cell migration was adopted. A stored
coordinate anchor can outlive a geometry reset, so `y * width + x` cannot replace
that coordinate independently of width. Native Move still derives its neighborhood;
TS topology measurements do not establish native CSR or runtime-packing gains.
Storage indices and offsets do not introduce another identity allocator. RAM
overreserve is acceptable when it improves raw CPU/cache behavior; volume-only
packing is secondary to measured read and computation costs.

Runtime pages and reusable operation scratch use explicit memory resources.
Control-plane ownership may retain a memory resource across snapshots; there is
no atomic reference count per Item. A snapshot pins immutable pages, a first write
detaches affected storage, and a rejected nested draft cannot change its parent.
Memory resources outlive every container and borrowed span using them. No arena
reset or slot reuse can invalidate a live snapshot, native operation or output.

`PagedArray` keeps the original flat pointer index for direct reads. Small roots
own those value pages directly. Growing past 32 pages transfers their ownership
to directory branches, with 32 pointers per branch; the flat index then borrows
those addresses. Large-root copies retain branches instead of every value page.
A write detaches its addressed branch before checking the page's owners, then
updates both internal pointers without a fallible step. That order also exposes
aliases inside owning handles to `prepare_write`. The first branch pointer lives directly in
the root's metadata; further pointers use a vector.

The owning mode follows `first_branch`, independently of shrinking size. A failed
append after promotion may retain a valid large root over the same 32 pages; its
logical values and size remain unchanged. Removing the final page resets the
empty root to direct ownership. Complete branch retirement releases its root
edge; partial retirement detaches that branch before editing it. Value-page size,
canonical values/order and the root-identity witness stay unchanged. Stable erasure
moves each writable Page segment once and copies its boundary value before the
next Page detaches; retained owning values are never moved from. Copy counters
retain root and value-page detachments; copied bytes include both directory tiers
and the direct read index, not only payload bytes.

Physical slots and canonical Item order are separate concerns. Removal cannot
silently change iteration, tie-breaking or first-occurrence semantics. Narrow
storage is permitted only after range admission; large authored demands and
geometry must remain bounded by concrete work rather than blind allocation.

`RuntimeState` owns private Item slots, canonical handle order and the free list.
By-value append/write, ordinal and stable ID-set retirement own Item storage writes,
including hydration and unpublished native callbacks. Gameplay draft operations
also mark changes and own facts/publication; direct storage calls do not publish.
A failed multi-container mutation discards its enclosing draft. The Item boundary
does not own the separately mutable Space registry or its authored definitions.

Reset captures terminal receipts first, then retires the selected IDs in canonical
order through the same slot/release owner as individual removal. One stable
handle-order compaction preserves survivors and subsequent LIFO physical reuse.

Item ID lookup derives a private snapshot-local COW table. An 8-byte bucket holds
only a fingerprint and the first canonical physical slot; 4-byte per-slot links
retain all same-ID occurrences in order. Exact numeric equality resolves collisions,
and pair lookup reads each occurrence's live UID. Append/retire update metadata;
an actual ID rewrite discards it for lazy rebuilding. Incomplete native builder
states keep the original linear lookup and its prefix failure precedence.
Removal selects its terminal Item through that lookup. A prepared singleton ID
searches only the narrow canonical handle order before stable erasure; raw aliases
and incomplete native candidates retain the complete retirement scan. A preceding
lookup may prepare complete metadata. No index owns another Item payload or
retained string dictionary. Diagnostic
capacity bytes exclude page/pool overhead and retained COW versions; lookup work
counters follow one snapshot lineage, excluding discarded or unrelated branches.

Committed endpoint ID membership reuses that lookup only when its owner reports
prepared metadata. The readiness accessor neither prepares storage nor reads
diagnostic counters and proves no semantic world validity. Cold predecessors keep
the requested-ID capped scan; cold final worlds keep their complete lazy scan.
Prepared endpoint flags are stable during projection. Before reads update that
exact wrapper's diagnostic lineage: a failed transaction may retain those reads,
while a published child need not inherit reads made after its fork. These counters
are not transaction-wide totals and never determine gameplay eligibility.

Committed Job-start membership prepares its temporary live/settled sets only at
its first start event, including converted internal admissions. Settled membership
reads the entire fact collection, so a grouped start followed by completion or
cancellation survives even when a newer start is visited first. No-start receipts
prepare neither set; no persistent Job index is retained.

Board membership is a separate optional snapshot index: sorted runtime Space keys
address contiguous ranges of canonical Item ordinals. Copies share immutable
membership; every query still reads that snapshot's live Item payload. Append,
retirement or a Space change discards membership, while coordinate, hold and
receipt writes retain it. Producers prepare it after admission guards and before
pinning query facts. A foreign Config, incomplete native candidate or allocation
failure keeps the original scan and its failure order. Membership diagnostics
follow the same snapshot lineage; they exclude later work in temporary or rejected
copies. Whole-command timing and Runtime pool counters include that work.

Any/empty Patterns also have cold-compiled required/empty neighborhood masks.
`RuntimeState` can supply one optional occupancy bitboard per queried Board;
Item/Group Patterns retain canonical payload scans. The first cache admission
uses the complete safe-row preflight, then locally checked Item writers preserve
that proof independently of ordinal membership. Known payload-only writes retain
occupancy; spawn/retirement change one bit and Move changes two. Invalid geometry
or clearing a raw duplicate drops the affected mask for lazy reconstruction.
A pinned Space-registry root witnesses exact facts geometry, including public
native writes. The private COW header, entry Page and mask detach in that order;
neither a hidden Page alias nor a rejected child can mutate a parent. Optional
allocation failure keeps the former scan. Occupancy diagnostics follow the same
lineage rule as membership; pool counters include discarded preparation too.
Non-excluding free-cell checks reuse an already prepared mask with the exact
Space-registry root witness. Cold/stale masks and outside-geometry or excluding-ID
checks retain the former scan without forcing metadata preparation.

Schedules skip cohort sorting only when their existing gather proves strictly
increasing IDs; equality and disorder retain the same sort and comparator. Full
settlement/admission validation remains unchanged. Its scratch insertion reuses
the empty bucket found before growth, probing again only after rehashing.

## Profiling and evidence

Optimized native artifacts retain source symbols. Optional preallocated profiling
records identify Tick, phase and domain operation without allocating strings in
hot paths. Domain counters explain scanned candidates, visited cells, writes,
blocks, page detachment and copied bytes. Memory accounting distinguishes logical
pool requests from upstream heap allocations, retained capacity and process RSS.
Hardware CPU/cache counters come from the host profiler; they are not fabricated
from software timings. Diagnostic overhead is measured separately, and claimed
speedups require uninstrumented matched runs with identical work and outputs.

Raw traces, source/artifact hashes, parity receipts, memory diagnostics and the
bounded experiment ledger live under `.out/cpp-quest/`. The single tracked engine
performance report remains `benchmark/engine.md`; historical measurements retain
their original source and cadence boundaries.

Representative content follows Mini and full Serakki: ordinarily 20–30 Spaces,
primary optimization interest through roughly 100, and 150–192 stress worlds;
large Boards 17×17 and exceptional 21×21, about 60–70% occupied and 40–50% of those
Items active. Per Board, moving beings ordinarily number a few (10–20 stress),
Move commonly occurs every 1.5–2 seconds and reselects the nearest reachable local
target. Fast mechanisms may have around 20 owners at 100/200 ms. Production has
roughly 10–15 owners per Board (20 reserve), 100 world-wide (150 reserve), with
30–120 second ordinary Jobs and rare 300 second Jobs. Broad world queries and bulk
resets are uncommon. These are workload profiles, not admission limits. Processing
100 ms of simulation in under 100 ms is a challenge, not a hard deadline for the
extreme synthetic world.

# Serakki C++ engine

This independent C++23 implementation targets the same gameplay contract as the
TypeScript reference and native Rust engine. It is under construction: native
primitive checks do not establish whole-engine parity or performance.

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
`--adapter-only` flag compiles the host boundary while the core is being completed;
it does not publish a loadable addon. `argc cpp-shadow` builds the addon and runs
the existing TS/native trace corpus with `SERAKKI_NATIVE_ENGINE_BINDING=cpp`.
The same traces and public ABI serve both native implementations.

The module exports `NativeEngine`, constructed from a normalized bootstrap JSON
string, and `NativeEngine.fromSession(sessionJson, identitiesJson)`. Its
`bootstrap_json`, `apply_json`, `apply_measured_json`, `apply_recorded_json`,
`apply_recorded_measured_json`, `checkpoint_json`, and `free` methods retain the
existing native loader ABI. Constructors optionally accept one diagnostics JSON
string, for example `{"profile":"trace","traceCapacity":4096}`; omission selects
`off` and zero trace capacity. `diagnostics_json()` returns the core's diagnostic
projection. JSON arguments are primitive strings; the adapter does not coerce JS
objects or numbers.

Measured application times only the core invocation. Recorded identity parsing,
Node argument decoding and response serialization remain outside that timer.
Results own their endpoint snapshots and Config until encoding completes. The
addon catches native exceptions at every callback; constructor `EngineError`
messages contain the exact serialized error expected by the existing loader.

`game_json/service/json_output.hpp` owns one concrete byte buffer and reusable
DOM/record cursor scratch per native instance. Typed State, terminal Item, event
and Applied writers append directly to it. Their existing DOM APIs cross the
named wire-to-captured-DOM boundary using the same field policy; ordinary addon
output builds no complete State/events DOM or measured outer-envelope DOM.
Counter and location projections are shared with cold result writers. Existing
small operation outcomes, recorded identity metadata and diagnostics remain cold
ordered JSON values and stream through an iterative walker. Raw Item source is
read from pinned Config, without a second serialized definition catalog.

The NAPI UTF-8 string creation copies completed bytes before buffer reuse. The
snapshot/event/Config owners remain alive through that copy. `free()` releases
buffer capacity with its original allocator. Diagnostics `output` fields describe
the last completed response's bytes, capacity and actual byte-buffer growths;
they do not include their own unfinished response. Output memory accounting is
separate from Runtime pool counters. The shared `js_text` escaper validates every
raw key/value, including control/NUL bytes. Current text remains valid UTF-8;
future exact UTF-16 transport must extend this logical-text/wire/captured boundary,
not expose private encoded placeholders as the original JS String.

Native builds compare input hashes before and after compilation and stage outputs
until that comparison succeeds. This includes authored sources/headers, regression
fixtures, vendored headers, build/tool declarations, selected compiler/runtime
headers and executable tool identities. A changed input rejects the candidate
before publication or execution; each output directory also has one build owner.
The before/after manifests live beside its artifacts under `.out/engine-cpp/`.
The macOS SDK C++ headers and system libc++ remain one ABI pair. Windows packaging
is a later target; this entrypoint adds no Linux build or platform tuning.

The isolated LTO experiment accepts `SERAKKI_CPP_LTO=off` (default) or `thin` for
core and addon builds. Thin compilation adds `-flto=thin`; pinned Clang selects its
matching `libLTO.dylib` for Apple ld. Final Thin links retain their generated Mach-O
objects under the owning output's `lto/` directory with `-object_path_lto`.
The build guard includes the selected mode, plugin, linker and debug-tool
identities. `argc cpp-lto-probe` verifies the compiler/linker pair.
`argc cpp-lto-benchmark off|thin` measures a previously frozen artifact on the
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

## Memory and data

Immutable prepared Config owns authored programs and definition identities.
Portable string UIDs are translated once to compact internal references; numeric
indices never replace external identity ordering. Runtime owns canonical dynamic
values. Indexes derive membership or geometry from a specific version and never
become another authoritative world.

The definition vocabulary is interned for Config lifetime. Dynamic Item IDs,
revisions, holds and Space-instance keys instead own pooled immutable identity
text with non-atomic lifetime references. Retired identities must not accumulate
in a permanent intern table. Last release returns text payloads to the pool;
retained snapshots keep exactly the identity values they still need. Every Runtime
snapshot also retains its static symbol owner. Captured Self receipt ranges are
read through their explicit subject snapshot, separately from pinned query facts
and context geometry/Atmosphere.

Runtime pages and reusable operation scratch use explicit memory resources.
Control-plane ownership may retain a memory resource across snapshots; there is
no atomic reference count per Item. A snapshot pins immutable pages, a first write
detaches affected storage, and a rejected nested draft cannot change its parent.
Memory resources outlive every container and borrowed span using them. No arena
reset or slot reuse can invalidate a live snapshot, native operation or output.

Physical slots and canonical Item order are separate concerns. Removal cannot
silently change iteration, tie-breaking or first-occurrence semantics. Narrow
storage is permitted only after range admission; large authored demands and
geometry must remain bounded by concrete work rather than blind allocation.

`RuntimeState` owns private Item slots, canonical handle order and the free list.
By-value append/write and ordinal retirement are the sole Item storage writes,
including hydration and unpublished native callbacks. Gameplay draft operations
also mark changes and own facts/publication; direct storage calls do not publish.
A failed multi-container mutation discards its enclosing draft. The Item boundary
does not own the separately mutable Space registry or its authored definitions.

Item ID lookup derives a private snapshot-local COW table. An 8-byte bucket holds
only a fingerprint and the first canonical physical slot; 4-byte per-slot links
retain all same-ID occurrences in order. Exact text equality resolves collisions,
and pair lookup reads each occurrence's live UID. Append/retire update metadata;
an actual ID rewrite discards it for lazy rebuilding. Incomplete native builder
states keep the original linear lookup and its prefix failure precedence.
No index owns another Item payload or retained string dictionary. Diagnostic
capacity bytes exclude page/pool overhead and retained COW versions; lookup work
counters follow one snapshot lineage, excluding discarded or unrelated branches.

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

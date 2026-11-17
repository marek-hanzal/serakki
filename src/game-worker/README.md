# Game Worker

One selected execution owner holds each playable Game's canonical world, simulation,
gameplay decisions, Detail subject, interaction hold and save snapshot. Electron selects
the C++ engine in a dedicated utility process; browser demos select the TypeScript engine
in a dedicated Worker. The renderer owns static media, input pixels and presentation.
Acquisition failure never changes the selected engine.

The [protocol schema](schema/GameWorkerProtocolSchema.ts) is the exact wire contract.
Its plain objects, arrays, scalar IDs and finite errors carry no Effect, closure,
class instance, hydrated Item or Runtime. The shared server and each selected backend use
Effect internally. The host-facing
[client](type/GameWorkerClient.ts) exposes Promises and subscriptions; UI may wrap it
with [requestGameWorkerFx](fx/requestGameWorkerFx.ts) and existing Atoms.

## Owners

| Concern | Public owner |
| --- | --- |
| Closed operations, results, frame and host-I/O vocabulary | [GameWorkerProtocolSchema](schema/GameWorkerProtocolSchema.ts) |
| Canonical browser Worker entry and scoped execution root | [gameEngine.worker](worker/gameEngine.worker.ts) |
| Finite backend authority without arbitrary Effects or Runtime access | [GameWorkerExecution](type/GameWorkerExecution.ts) |
| Explicit TypeScript browser engine and semantic projection | [createTsGameWorkerExecutionFx](fx/createTsGameWorkerExecutionFx.ts), [createTsGameWorkerProjectionFx](fx/createTsGameWorkerProjectionFx.ts) |
| Native desktop engine and numeric projections | [C++ boundary](../engine-worker/README.md) |
| Host-selected process transport | [GameWorkerTransportFx](context/GameWorkerTransportFx.ts), [GameWorkerTransport](type/GameWorkerTransport.ts) |
| Cooperative fiber scheduling and scoped MessageChannel | [createGameWorkerSchedulerFx](fx/createGameWorkerSchedulerFx.ts) |
| Admission, cancellation, lifecycle and host save receipts | [createGameWorkerServerFx](fx/createGameWorkerServerFx.ts) |
| Finite domain dispatch and pinned queries | [runGameWorkerOperationFx](fx/runGameWorkerOperationFx.ts) |
| Original Runtime lock and protected atomic commit boundary | [protectGameWorkerCommitFx](fx/protectGameWorkerCommitFx.ts) |
| Shared projection cadence, credit and DTO patches | [createGameWorkerPublicationFx](fx/createGameWorkerPublicationFx.ts) |
| Exact interaction source, Item hold, target validation and drop | [createGameWorkerInteractionFx](fx/createGameWorkerInteractionFx.ts) |
| Request settlement, applied cache, coalescing and accepted host I/O | [createGameWorkerClientFx](fx/createGameWorkerClientFx.ts) |
| Semantic Board and Detail projection values | [GameViewSchema](../game-view/schema/GameViewSchema.ts) |
| Host pause sources and retirement | [bindGameWorkerHostFx](../playable-game/fx/bindGameWorkerHostFx.ts) |

This domain is a dense process boundary: admission, projection credit, interaction identity
and shutdown share one session lifetime. Domain operations remain in their existing
owners. The server does not introduce a second Runtime store, generic RPC registry or
command implementation hierarchy.

The browser entry passes the TS factory explicitly. Electron's renderer Layer binds
the native transport; trusted main starts the fixed utility entry and transfers one
private MessagePort without relaying gameplay. Main owns utility termination on host
retirement or renderer navigation. The utility passes the C++ execution factory explicitly.
Only the chosen backend captures save checkpoints or evaluates semantic projections;
the shared server sees scalar session facts and delivered DTOs.

## Open, requests and commands

Every envelope has `protocol: 1` and an opaque `sessionId`. Each new load, restore or
reset acquires a fresh ID. `session.open` sends the portable config, a fresh-world
intent or a complete `{ sequence, identityCursor, random, state }` checkpoint, current
player preferences, simulation mode and an explicit host-save capability. Config crosses once.
Runtime role IDs are positive safe integers; authored UIDs remain u32 and host IDs remain opaque text.
Resource bytes, URLs, textures and audio
buffers stay in the renderer's static catalog. Replies repeat the request ID and exact
operation discriminator; no result is inferred from arrival order.

| Operations | Meaning |
| --- | --- |
| `session.open`, `session.activate`, `session.close`, `session.fail` | Prepare, admit, settle or freeze one session |
| `request.cancel` | Cancel one pending request before its protected commit boundary |
| `playback.set`, `simulation.advance` | Revisioned desired pause/mode; explicit bounded manual advancement |
| `view.set` | Select the current Board and at most one exact Detail watch |
| `item.activate` | Domain activation |
| `production.start` | Immediate paid Production start of an explicit `productionUid` |
| `production.cancelJob` | Exact active paid Job cancellation |
| `session.preferences` | Explicit current host preferences for assistance and cheat permission, independent of saved State |
| `game.acknowledgeEntry` | Monotonic saved entry acknowledgement |
| `cheat.setSpeedUp`, `cheat.spawnItem`, `cheat.removeItem`, `cheat.setWorldTime` | Explicit cheat operations with Worker admission |
| `studio.showSpace` | Ephemeral-only selection of one exact initialized runtime Space; keeps world state and uses the canonical current/previous navigation owner. Studio waits for the rendered target before reporting success. |
| `studio.resetSpace` | Atomic reset of one exact initialized Space |
| `studio.relocateItem` | Manual ephemeral-only fixture transfer to one exact initialized cell, preserving live ownership and paid work without gameplay contact |
| `interaction.start`, `interaction.execute`, `interaction.cancel` | Capture one source and Item hold, execute a pending or direct intent, or release it |
| `board.read`, `studio.instances`, `studio.productionStatus`, `studio.inspectState`, `studio.boardText` | Explicit pinned tool reads, never a UI Runtime subscription |
| `save.flush`, `save.manual`, `save.validate` | Durable save requests and restore admission |

UI Board/Detail origin is checked once when the server admits the intent. Closing its
watch or panel cannot revoke an already accepted mutation; its UI operation outlives
component retirement. Explicit cancellation remains a separate protocol operation.
Board activation, player Production Start and Stop, interaction start/direct semantic execution and Delete carry the exact Item ID, definition UID and location. The same live identity,
definition and exact Board cell must still exist. Counter changes do not retire that reference.
Interaction target occupants carry ID and definition, with their cell in the enclosing target slot.
The Worker rechecks these semantic references and gameplay rules under the original Runtime
write lock. Same-ID transforms, relocation, removal and replacement invalidate the intent.
Player Production Start and Stop also recheck the live Line control inside that lock before payment or cancellation. Stop addresses the exact Job and does nothing if it has already settled; tool cancellation addresses the Job without the player control gate.
Exact `interaction.execute` and tool-origin `cheat.removeItem` retain revision checks; their references
come from a pinned `studio.instances` query, never from the UI projection. Delete's wire
payload explicitly distinguishes Board semantic intent from tool revision intent.
`cheat.spawnItem` accepts an optional concrete `origin` for ordinary nearest-free Drop; omission uses the selected Board geometry center. Camera projection belongs to the caller, and explicit Studio coordinates share this placement semantics.

UI does not evaluate Conditions, select
materials, plan production, validate a drop or reconstruct Job state.

The ordinary client admission limit is 64 outstanding requests, including successful
mutation receipts still waiting for their applied projection. Excess requests reject
before transport. Lifecycle/cancellation and coalesced view/playback control remain
available while ordinary admission is full. Replies carry `settledThroughSequence`;
a successful mutation resolves to its UI caller once that sequence is applied or its
presentation has retired. Retirement never changes an acknowledged commit into failure.
The lifecycle receipt `game.acknowledgeEntry` resolves on its canonical reply without an applied-view
barrier. Installed entry settlement must finish its guarded preference acknowledgement and durable
flush before close can retire presentation; waiting for that view would invert this dependency.

Cancellation is a request, not a claim of rollback. The Worker may cancel queued work
or planning before the original Runtime lock admits the protected update; an admitted
atomic commit or host write finishes. Its actual result wins a later cancellation.
No automatic mutation retry exists. A broken transport gives unresolved requests
`outcome-unknown` while retaining the concrete transport failure as session diagnostics.

## Projection and traffic

Expensive Board/Detail projection is dirty-driven and capped at 30 Hz, independently
of simulation cadence. There is at most one unacknowledged frame. While it is in flight,
new commits replace the pending endpoint rather than enqueueing snapshots or evaluating
every discarded view. ACK follows application to the host cache, before display listeners
and independently of React/Three.js/rAF. Missing display frames cannot stall the engine.

The TS semantic projection owner compiles immutable Condition boolean and ordered admission programs once for its exact Config through
[`compileConditionPlansFn`](../condition/fn/compileConditionPlansFn.ts), the same preparation used
by the Runtime layer. Static reference failures remain data until their original preflight position;
live origin and Counter subject admission still run on every check. Only the same Config object and
exact authored root may reuse a plan; another Config or unknown root compiles locally. Its weak Item
ordinal index shares only exact-array topology. Board actor selection reads one Space’s ordinals
in Runtime order and resolves current values from the exact supplied Item array. An unknown
array prepares only the requested Space cohort, without building the full identity index;
standalone reads without the index retain their scan. A fresh Board read projects current actor values.
Each admitted
projection acquires fresh lazy Board query candidates
for its one pinned Runtime, shared across Board, Detail and interaction reads. Early interaction
capture and frame revisions precede any preparation yield. Target-only publications may reuse
one completed Board/Detail projection only for the identical committed transition, view selection,
Detail subject, Board epoch and navigation notice. Every accepted transition or selection clears
that receipt; a read overtaken by another transition cannot retain it. Interaction, session values,
hints and frame receipts remain fresh. Runtime candidate preparation and standalone Condition results
never survive a publication; nested reads of another Runtime retain their existing mismatch fallback.
Credit, coalescing, cadence and the value-only protocol are unchanged.

[readGameDetailViewFx](../game-view/fx/readGameDetailViewFx.ts) evaluates material inputs once for each live recipe whose values enter Detail. Hidden Production recipes retain their ordinary visibility, availability and Run while admission order, then skip pure material planning; the sole Action recipe keeps its hidden input/control projection. The same local result supplies new-start readiness and the [pure input projection](../item-detail-read/fn/projectItemLineInputsFn.ts). A Job proves its inputs were consumed at start; paid input presentation masks current supply, while new-start readiness remains independent. Removed Detail projects requirements without inventing a live origin. Input plans and evaluation scratch stay local to the read; only semantic Detail DTO values may use the exact-transition reuse above, and no execution plan crosses the protocol.

The first frame is a snapshot. Continued frames carry actor-ID additions/updates/removals
against the acknowledged publication, plus small replaced Detail/interaction values. They are
semantic patches, not arbitrary JSON patches. Board identity has its own epoch. Current
world time, cumulative simulation-step count and through-sequence come from one pinned
commit. Control status has a separate revision so a delayed frame cannot undo pause,
failure or close. Scene time always comes from its frame, never a newer status message.

An invalid delta requests a fresh snapshot and retires that in-flight baseline without
ACKing corrupt data. A late ACK cannot revive it. Cosmetic hints are capped at 128;
overflow, reset or resync rebases presentation without replaying history. The canonical
Board, exact terminal Detail, interaction invalidation and command result are not cosmetic.
The Worker follows replacement/removal for the selected Detail across skipped frames.

Board also carries one latest navigation notice with its commit sequence: current-room
rebuild, or destruction with the final destination and home fact. This receipt survives
epoch reset, coalescing and resync independently of cosmetic hints. Ordinary navigation
clears it. Board observation starts after the current committed sequence and retirement
clears the receipt, so offscreen history is not replayed. The shell baselines the already
applied receipt on mount and owns only translation and its six-second display timer.
`view.set.boardObservationRevision` is the opening view revision or null: a new observation
always changes it, even if close/reopen coalesces. The shell admits a notice only from a frame
whose view revision covers the client's current observation; older valid frames still apply
and ACK normally.

Live Space navigation has a separate `{ sequence }` frame cue, independent of visual reset
and the navigation notice. Only the current Board observation captures it; pending changes
coalesce to one cue and publication consumes it once. Initial observation and resync snapshots
are silent. A newer unpublished navigation survives resync and follows its snapshot ACK;
the failed frame's cue is never replayed. Reopening Board retires the previous observation's cue.

An interaction captures one exact source and owns its transient Item hold, independently
of the input method and displayed Board. `interaction.start` carries a UI/tool origin for
one-time admission; the pending operation retains no view epoch. Navigation does not release
its source. The host explicitly cancels the interaction when its input flow retires.

`interaction-target` carries a changed semantic destination or null to clear it, with a
monotonic target revision coalesced to the publication cadence. Projection identifies the
source, preview and selector-based candidate Item IDs in the source Space; the host chooses
how to present them. Preview grants no mutation authority. Simple mode reads the current host preference; changing it dirties the projection without replacing the interaction or its Item hold. Neither assistance nor active cheat permission is saved. Session `cheats.enabled` projects the host input; engine command admission reads that same input through `CheatModeFx`.

The interaction owner lazily retains only the last exact immutable source definition's
catalogue-derived Apply UID set under its factory Config. Close clears that single slot.
Live eligibility, Receive rules and ordered candidate IDs are reread from every supplied Runtime.

`interaction.execute` has three closed variants: `active` uses an interaction ID and its
owned hold; `semantic` directly names source/target identities, definitions and cells;
`exact` directly names pinned tool revisions. Both direct variants execute without an
interaction session, hold acquisition, preview or observed Board. The active variant
includes its final destination and clears any queued preview; no input event is implied.
Selection, hold release and application share the original canonical lock. Direct variants cannot bypass another interaction’s hold; active preview captures its exact token and releases it only in its read-only candidate. Close retires ownership even if a frozen/disposed session refuses ordinary release. Missing input
destinations are host cancellation, never an engine target category. The Worker never
refreshes a caller's expected revision.

## Time and lifecycle

The Worker entry acquires its scoped MessageChannel before providing the Effect
scheduler to the server. The ordinary asynchronous `MixedScheduler` keeps its
2048-operation yield budget; queued continuations use message turns rather than
browser-clamped nested timers. Each turn owns one cancellable callback ID. The
server drains before the channel closes, and channel release uses the enclosing
scheduler. Session construction explicitly retains this host scheduler through
cold bootstrap, commands, Tick and shutdown. No scheduler or channel crosses the
wire. The TS backend retains Tick; the native backend owns its equivalent local cadence.

`prepared → active → closing → closed`; a fatal failure freezes the session. Prepared
bootstrap is paused and cannot write a save. Real presentation readiness activates it;
a Studio MCP batch explicitly activates its own prepared session. Frozen sessions reject
gameplay but permit pinned diagnostic/read operations and close/recovery.

The server retains live preferences, simulation and persistence settings separately from
the raw opening Config/State payload. Close and freeze keep the exact opening request
available until its fiber's completion observer retires that reference, after protected
bootstrap work and fiber-owned cleanup have settled.

Automatic time is local to the selected execution process. Each due wake advances at most one canonical
100 ms step. Pause/resume rebase cadence; a late wake discards every excess interval,
including under Speed up. There is no catch-up debt, enlarged `dt` or UI clock roundtrip.
Every iteration yields the event loop. Slow hardware therefore slows simulation.
Explicit manual advance remains available: 1–6000 whole steps in one atomic operation.
It is deliberate tool work, never elapsed-time compensation.

The host combines Board, menu, route, system, viewport and scene-loading pause reasons.
Each reason retains exact optional holder identities: clearing a retired scene's loading claim
cannot release its successor's claim. The client publishes only changed revisioned playback intent;
holders remain host-local and the wire still carries one paused boolean. A loading pause joins the
reply's applied view sequence before returning, so scene preparation includes the last in-flight Tick.
Clearing one reason cannot override another.
Electron suspend/lock state and browser visibility/minimum width are host concerns;
the Worker never derives them from time gaps. A native resume does not close Game Menu.

Close stops new gameplay admission and automatic work, cancels uncommitted queued work,
joins protected work, and performs the requested final flush or discard. It never waits
for the final view ACK. Save requests carry one checkpoint captured at the backend's
canonical read boundary, including RNG and the outside-rollback issuance cursor. Durable saves preserve
revisions and retire only transient holds; exact diagnostic checkpoints can retain holds.
Only an actual accepted host write advances its durable receipt. The host owns encoding/storage.
Failed flush keeps
the frozen session available for the owner's retry or explicit discard policy. An explicit
discard releases the transport after accepted host work drains, even when the close receipt
fails. The caller still receives that failure. Terminal close delivers the final status and
then clears retained presentation subscribers.

Fatal control status is immediate; terminal diagnostics follow the last protected
commit and are sent once before close acknowledgement. The host
joins accepted save and archive promises before releasing media or allowing a successor
to reuse the save slot, including after process failure. Only then is the execution transport terminated.
Prepared bootstrap rollback discards without creating a save. Replacement invalidates
the old session ID, subscriptions, Detail watches, interaction IDs and media capability.

## Verification boundary

[`test/game-worker`](../../test/game-worker) exercises the finite server and client with
actual MessageChannel structured cloning, held acknowledgements, cancellation, protected
host writes, malformed deltas and bursts. [`test/engine-worker`](../../test/engine-worker)
owns the separately selected native checkpoint/projection/save/close integration proof;
`argc engine-desktop-check` builds its exact addon before execution. Actual browser/Electron packaging and
runtime execution require their own platform verification; an in-process transport test
does not establish either.

# Runtime and session map

This map covers the live-game island. `game-runtime` is the canonical mutable state owner; the neighboring roots own time, persistence, session execution, package lifecycle, and downstream facts. This README does not make them one domain.

Gameplay meaning remains in [`GAME.MD`](../../wiki/_internal/engine/game.md). Use [`DOMAIN_ATLAS.md`](../../wiki/_internal/engineering/domain-atlas.md) for the wider repository.

## `game-runtime`

Role: canonical mutable gameplay state.

Owns:

- `RuntimeSchema` and runtime validation.
- The one `SubscriptionRef<CommittedTransition>` store.
- Runtime Item identity, revision and aggregate reads.
- Atomic mutation and publication.

Public entrypoints:

- [`context/RuntimeStoreFx.ts`](context/RuntimeStoreFx.ts) — serialized store capability.
- [`context/RuntimeItemIndexFx.ts`](context/RuntimeItemIndexFx.ts) — derived Item identity and Space membership preparation, acquired by [`fx/createRuntimeItemIndexFx.ts`](fx/createRuntimeItemIndexFx.ts) once per Runtime layer.
- [`context/RuntimeValidationFx.ts`](context/RuntimeValidationFx.ts) — session-owned evidence that an exact immutable Runtime passed its invariant checks under one exact Config, acquired by [`fx/createRuntimeValidationFx.ts`](fx/createRuntimeValidationFx.ts).
- [`fn/indexRuntimeValidationItemsFn.ts`](fn/indexRuntimeValidationItemsFn.ts) — first-ID lookup and ordered production cohorts shared by one candidate's Input, Delivery and Job checks.
- [`fx/modifyRuntimeWithTransitionFx.ts`](fx/modifyRuntimeWithTransitionFx.ts) — mutation plus exact committed transition.
- [`fx/modifyRuntimeFx.ts`](fx/modifyRuntimeFx.ts) — result-only mutation surface.
- [`layer/GameRuntimeLayerFx.ts`](layer/GameRuntimeLayerFx.ts) — config plus fresh or hydrated Runtime composition, including the recursive Apply/Receive settlement capability used by Move and positioned Item outcomes.

Depends on:

- behavior: Item resolution/revision/location checks and Production Line/Input/Job/Delivery validation or cleanup.
- contracts: Game Config, Game Value, Item Definition, Item Location, Game Event and production state schemas.

Used by:

- Game Session, Tick, gameplay commands, save/hydration, diagnostics and presentation projections.
- Production operations that read or mutate the same Runtime transaction.

Important invariants:

- One validation pass derives its production identity lookup and Input/outbound-Delivery/Job-material cohorts directly from the candidate. It shares that preparation across the three complete checks, creates no owner map for an unreferenced population, and retains no data across passes. Standalone checks prepare their own data; a supplied preparation for another exact Runtime is replaced. First-ID lookup remains separate from malformed consumed-tree diagnostics, which retain every duplicate in Runtime order. Execution topology receipts never certify the mutations that supplied them. No persistent registry or additional store is introduced.
- Every write resolves live facts, plans from one pinned snapshot, validates the candidate, then publishes once. Direct diagnostics and admission without a proven predecessor run every checker. The Runtime layer shares one weak validation receipt owner between initial admission and commits; only a successful check issues evidence for the exact Runtime and Config. Valid successors share weak Item-local proofs under that Config, avoiding a fresh full-population Set per Tick; unchanged Item objects remain locally valid independently of their surrounding world. Failed drafts contribute no proofs. Unstarted bootstrap has no evidence. No evidence enters Runtime, State or events.
- Incremental commit checks new Item object references in candidate order for Counter, Reaction, Schedule and Line Lock state. Reuse relies on immutable snapshots, never matching IDs alone. One linear comparison proves unchanged inputs for global checks: ordered IDs; Job IDs/owners and Item parent relationships for ownership cycles; physical root origins plus the exact Space registry for occupancy and geometry; location scopes and origin/return Spaces, Inventory maps, registry and Current/Previous for Inventory validity (coordinates, generation and travel progress do not invalidate it); definition references and default selections for default Lines. A changed relationship reruns its complete global checker. Space execution/Lock checks reuse exact unchanged state entries only with the same registry and Config. Input, Delivery, Job and Atmosphere checks still read the complete candidate. Geometry passes share one definition lookup per instance, still check every physical position and resolve current bindings anew. Complete ordered diagnostics and the atomic commit boundary are unchanged; there is no dependency graph or mutation journal.
- Calculation builds a Runtime draft and ordered internal `EngineFact` receipts. The commit validates the complete draft, projects public events once against that final Runtime, then publishes both in the same `CommittedTransition`; events are never a second store. Event-time physical Space is captured by the emitting operation, including owner-based receipts and internally held losses. Projection carries it forward without resolving positions from the final Runtime; a multi-step replay may have moved or removed that owner. Transient event provenance is not stored in State. Successful removal operations emit `item:removed` with the complete terminal `RuntimeItem` snapshot. The snapshot follows the unpublished draft through the result/fact flow, so abandoned plans and rejected commits publish nothing. The Worker retains that exact terminal subject for an open Detail and projects its semantic values; Runtime Items never cross into presentation. UI neither reconstructs terminal state from earlier renders nor treats the retained Detail as gameplay authority.
- Nested `RuntimeFx` reads inside a write default to the pinned pre-transition snapshot passed to the update. Explicit-snapshot operations scope nested reads to their own immutable input, so successive Tick lifecycle operations see earlier results without exposing their partially built candidates.
- Failure, interruption and an unchanged event-free result publish nothing.
- Public Item lifecycle projection suppresses birth, expiry and removal for identities born and retired entirely within one publication. Earlier draft operations still see those identities and their effects; Move and Apply/Receive retain their own causal projection. Presentation and audio receive only the coalesced public facts.
- Public Counter changes likewise omit identities absent from both the previous and final Runtime; changes for identities present at either boundary retain their operation order. Internal Reactions evaluate explicit draft Runtime snapshots and never consume this public projection.
- Runtime items may carry a transient `movementHoldId` owned by one exact pending item interaction. Item Interaction acquires/releases it through ordinary serialized writes; only the held identity's own Move reads it and blocks its entire owning attempt before selection. Replace and removal discard it, and State projection omits it. Hold bookkeeping preserves the gameplay revision and canonical location.
- Optional `lineSelectionLocks` stores `{ lineUid, unlockConditionUid }` by exact consumer-pool key on an Item or Space execution state. [`prepareLineSelectionFx`](../production-line/fx/prepareLineSelectionFx.ts) checks unlock at ordinary opportunities, before Line readiness. Save/load validates references without evaluating expiry. Observed unlocks survive ordinary unavailable/blocked attempts; new Locks roll back with failed Outcomes. [`modifyRuntimeWithTransitionFx`](fx/modifyRuntimeWithTransitionFx.ts) publishes exact observed releases even when the command returns a typed rejection, preserving the original error and discarding all other candidate state/facts. Interruption and defects retain ordinary transaction rollback. Remove/Replace/reset discard exact-owner state. Lock writes preserve schedule identity and compatible lazy/prepared Item index topology; identical active Locks preserve every Runtime/Item/revision reference and emit no changes. Move itself retains no selection or path.
- Input and job/reserved material ancestry must terminate at a Board or Delivery root. Aggregate validation rejects self and multi-item ownership cycles at commit and hydration, before an installed save restore can discard the current Game. Local owner/line/slot checks still report missing references independently.
- Physical queries use one [`item-location` reader](../item-location/fx/createItemPhysicalContextReaderFx.ts) bound to their exact pinned Runtime. Reaction observation shares that reader with its physical owner reads for one immutable wave; standalone queries create a local reader. Item ancestry reuses already-prepared Runtime ordinals when available, reading values from its own exact Item array; standalone Item and Job identity maps remain separately lazy. Direct roots build neither map. Every selected candidate is still resolved, preserving late invariant failures. The optional capability is reused only for the identical Runtime object, never caches physical origins and ends with its owning snapshot. [`ItemPhysicalContextFx`](../item-location/context/ItemPhysicalContextFx.ts) is a Runtime lookup capability: its public `readFx` imports only the exact [`ItemNotFoundError`](../item-resolution/error/ItemNotFoundError.ts) type to expose ancestry's existing failure channel. This type-only edge permits neither the error's runtime value nor other Item Resolution imports; the dependency gate preserves the full restriction for every other Location, Item Definition and Game Config module.
- The Runtime layer owns one optional [Item index](context/RuntimeItemIndexFx.ts). Its weak keys are exact immutable Item arrays; values contain only first-ID ordinals, duplicate-ID presence and ordered direct-root Space/held/Delivery membership. Concrete mutation owners share that metadata only when IDs, order and membership remain unchanged, including before its first lazy preparation; Board/Delivery conversion cannot share it. Unknown arrays prepare independently. Readers always obtain Item values from their own exact snapshot; old snapshots and abandoned drafts remain isolated without rollback invalidation. Self Counter admission reuses an already-prepared identity lookup. Delivery reconciliation peeks at existing topology without preparing it and still reads current travel phase, Input capacity and Jobs for each call; duplicate identities retain sequential fallback. The index contains no Item values, physical ancestry, cell geometry or Condition results and is absent from Runtime, State and the Worker protocol. Standalone operations retain native lookup fallback or acquire a local preparation.
- Reaction observation shares one lazy [Space candidate preparation](../item-query/fx/createItemQueryCandidatesFx.ts) per exact wave snapshot. Local queries merge the indexed direct roots from their Space with all held candidates in original Runtime order; selector filtering still precedes held ancestry validation. A mismatched preparation is replaced with one for the current exact Runtime; global queries use the complete population. Reaction supplies its optional preparation only during observation, never sequential Line attempts; the next wave creates a new one. Pattern reads reuse a lazy direct-Board cell index only in that snapshot's preparation, excluding delivery claims and held material and preserving original occurrence order. Public events do not drive index maintenance or canonical evaluation.
- The same observation boundary shares lazy [lighting source preparation](../lighting/fx/createLightingSourcesFx.ts) for illumination and RGB Conditions. It groups sources by physical Space in Runtime order, without retaining tile results. [Tile reads](../lighting/fx/readTileLightingFx.ts) accept that preparation only for the identical pinned Runtime; standalone or mismatched reads project only their requested Space. Context still owns geometry/environment, while pinned facts own time and sources. Each wave discards the preparation; renderer lighting and Tick publication are unchanged.
- Runtime owns optional `currentPlaylistUid`, preserved by State projection/hydration. Playlist outcomes select it in the same atomic draft as other outcomes; omission selects the global pool, repeated selection is a no-op, and audio observes the committed value without becoming gameplay authority.
- [Counter settlement](../counter/fx/settleCountersFx.ts) creates fresh query, physical ancestry and lighting preparations for its one post-Reaction snapshot. All Influence decisions read that same snapshot before any Counter replacement is applied. The scope ends with settlement; it cannot reuse a preceding Reaction wave or survive into the next step.
- Runtime owns optional `previousSpace`, persisted by State projection/hydration. [`settleRuntimeNavigationFn`](fn/settleRuntimeNavigationFn.ts) records the final navigation of one command or complete fixed step; draft outcomes and receiver transport never write history. Tick settles each step before replaying the next under the same lock. Its outer publication preserves that already-settled history; ordinary commands settle history at commit. Previous Space resolution reads settled history from the operation snapshot.

Runtime and State carry `simpleMode`, an exact-save assistance choice. Generic new sessions and hydration default missing values to `false`; projection always writes the effective boolean. Installed Game bootstrap applies the current shared `SimpleModePreferences` default only for a new world, before publishing it; Continue and restored slots retain their saved choice. Studio, tutorial and authored public demos do not inherit this installed-player default. [`setSimpleModeFx`](fx/setSimpleModeFx.ts) changes only that Runtime in the ordinary transaction. Settings → Game edits it directly; production, interaction admission, Tick and cheats do not read it.

Runtime and State also carry monotonic `entrySeen`: omission means false and projection writes the effective boolean. [`acknowledgeGameEntryFx`](fx/acknowledgeGameEntryFx.ts) atomically returns true only for its first false→true commit; repeated acknowledgements retain the exact Runtime. The installed player's first ready Board admits it through the ordinary Game command/save boundary. It acknowledges tutorial and authored letter for that save; the global tutorial preference and Settings never clear it. Hydration preserves it, while a new game starts false. Gameplay, Tick and Studio authoring do not inspect this receipt.

When scoped Job work already selects the step-start Item cohort, Item timers reuse that same local selection. Timer and Delivery passes verify captured ordinal hints before use. Timer lookup resolves layout changes against the last pinned draft, never its mutable clock scratch; indexless and duplicate-ID fallbacks retain their existing resolution rules.

## Neighboring owners

| Domain | Owns | Start at |
| --- | --- | --- |
| `game-event` | Internal transition receipts, strict downstream event vocabulary and final projection | [`../game-event/fn/projectCommittedEngineFactsFn.ts`](../game-event/fn/projectCommittedEngineFactsFn.ts) |
| `simulation-time` | Fixed simulation quantum | [`../simulation-time/constant/SimulationStepMs.ts`](../simulation-time/constant/SimulationStepMs.ts) |
| `game-time` | Game-minute scalar, fixed-step clock calculation and derived period/phase enums | [`../game-time/fn/readGameTimeFn.ts`](../game-time/fn/readGameTimeFn.ts), [`../game-time/fn/advanceGameTimeFn.ts`](../game-time/fn/advanceGameTimeFn.ts) |
| `game-tick` | One-step automatic pacing, explicit manual budgets and lifecycle order | [`../game-tick/fx/advanceRuntimeStepFx.ts`](../game-tick/fx/advanceRuntimeStepFx.ts) |
| `item-schedule` | Interval pulses, one-shot Lifetime across storage and atomic timer reactions | [`../item-schedule/fx/advanceItemSchedulesFx.ts`](../item-schedule/fx/advanceItemSchedulesFx.ts) |
| `reaction` | Exact-instance waiting windows and bounded immediate weighted Line waves | [`../reaction/fx/settleReactionsFx.ts`](../reaction/fx/settleReactionsFx.ts) |
| `game-persistence` | Serializable State, hydration, save codec and autosave | [`../game-persistence/schema/StateSchema.ts`](../game-persistence/schema/StateSchema.ts) |
| `game-session` | One Runtime/Tick/save scope, command admission, subscriptions and fail-stop | [`../game-session/fx/createGameSessionFx.ts`](../game-session/fx/createGameSessionFx.ts) |
| `game-worker` | Finite process contract, session lifecycle and bounded projection publication | [`../game-worker/README.md`](../game-worker/README.md) |
| `playable-game` | Package-independent Worker client, static Resource catalog and URLs | [`../playable-game/type/PlayableGame.ts`](../playable-game/type/PlayableGame.ts) |
| `installed-game` | Directory/save bootstrap, scoped resource URLs, recovery, incident and finalization | [`../installed-game/fx/createGameEngineResourceServiceFx.ts`](../installed-game/fx/createGameEngineResourceServiceFx.ts) |

## Dependency shape

The module graph is acyclic; this domain-level island is not.

- `game-runtime ↔ production-input + production-delivery + production-job` is real behavior coupling. Runtime validation and identity cleanup call exact production operations; production resolves and mutates the canonical Runtime. Do not describe either side as globally upstream.
- `game-runtime → item-location` includes behavior for aggregate location checks. Physical ancestry reads import Runtime's exact Item reader in the reverse behavior direction; pure location calculations also accept `RuntimeSchema` through type-only edges.
- `game-runtime ↔ game-event` crosses at different layers. Runtime owns publication and imports event contracts; event projection may read already-committed Runtime facts. Events stay downstream truth.
- `game-session → game-runtime + game-tick + game-persistence` is lifecycle composition. Those owners do not import Game Session.
- `installed-game → game-worker client` and `game-worker server → game-session` are separate process-side behavior edges. Playable Game exposes the client plus host media. Package identity never enters Game Session, and no Runtime execution capability enters the renderer.
- `game-tick → production-delivery + production-job + item-schedule` is orchestration. Those lifecycle owners cannot import Tick's clock, replay or loop. Only Production owns Jobs and requests; immediate reactions compose shared Line evaluation and Outcome operations directly.

See [`../production-line/README.md`](../production-line/README.md) for the production half of the behavior cluster.

## Canonical flow

```text
GameConfig or State
→ GameRuntimeLayerFx
→ GameSessionLayerFx (Runtime + Tick)
→ createGameSessionFx (commands + subscriptions + save + disposal)
→ Game Worker server (finite commands + semantic projections)
→ value-only messages
→ Game Worker client (receipts + applied projection cache)
→ PlayableGame / InstalledGame (host media + directory/save identity)
```

Runtime commits are immediate. Worker Tick, persistence and diagnostics observe committed facts. Audio and Pixi consume bounded semantic publications and may lag without becoming truth.

[`replayRuntimeStepsFx`](../game-tick/fx/replayRuntimeStepsFx.ts) owns the background rotation, using [`selectSimulationSpacesFn`](../game-tick/fn/selectSimulationSpacesFn.ts) and the code-only [`BackgroundSimulationWindowMs`](../game-tick/constant/BackgroundSimulationWindowMs.ts). Runtime/State preserve only `spaceSimulationCursor`, the next slot; initialization, navigation and destruction maintain no second membership registry. Each step freezes current instance plus one stable ID-hashed slot. [`advanceRuntimeStepFx`](../game-tick/fx/advanceRuntimeStepFx.ts) and its local phases accept an explicit owner scope; standalone omission means all owners. Production replay always supplies its selected set. [`readRuntimeSpaceItemsFx`](fx/readRuntimeSpaceItemsFx.ts) reuses direct-root membership topology and resolves held ancestry against the exact snapshot. The scope selects execution, never a smaller Runtime for queries. Every visit earns 100 ms, with no entry catch-up. Job/Item timer credit uses step-start physical ownership; queue and Reaction attempts check live ownership. Other instances' direct effects and cleanup still finish atomically. World time remains global; local Atmosphere transition progress follows the selected instances.

One fixed step advances existing deliveries, freezes active Job work against that result, completes ready Jobs by stable ID, runs step-start Item schedules, and makes one ordered queue admission pass. New timed work earns no retroactive time; admitted zero-duration work settles immediately. Each caller applies all nested Outcomes inside the same unpublished step. Ready blocks remain canonical Jobs; timer blocks consume their pulse. World time earns its ordinary quantum before deliveries; Atmosphere progress advances after queue admission, followed by the bounded Reaction wave closure, one shared-snapshot Counter settlement and navigation history. An unavailable or blocked Reaction stays waiting and retries at most once per activation per step; success/no-op fires it and false rearms it. Its saved activation ordinal and identity-owned random cursor keep retries deterministic without hydration replay. Every phase-entry activation has its own attempt; up to 128 additional cascade attempts are permitted before phase rollback and entry-window quarantine. Counter clamps become observable to Reactions and Influence feedback only in the next step; applied bounds are not recalculated during hydration. [`advanceRuntimeElapsedFx`](../game-tick/fx/advanceRuntimeElapsedFx.ts) may replay several whole steps under one lock, then validates and publishes once. UI acknowledgement never appears in this flow.

Runtime owns required `time`, expressed in game minutes and projected unchanged to/from State. Fresh Runtime reads `config.start.time`. Tick imports `game-time` behavior to advance it once before lifecycle operations in each successful fixed step, including idle worlds. Ordinary Time Outcomes then assign through [`setRuntimeGameTimeFn`](../game-time/fn/setRuntimeGameTimeFn.ts) within the unpublished caller draft; the cheat command reuses that operation behind its own admission. There is no final clock overwrite or assignment marker. Operation Conditions retain their pinned snapshot, subsequent operations see successful assignments, and final Counter Influences read the post-reaction clock. `game-time` imports the immutable simulation quantum, owns the scalar and standalone period/phase enum value contracts, and derives facts from an explicit time input without reading Runtime or maintaining another store. Renderer lighting and authored Conditions read that canonical clock through their existing owners, without another clock mirror.

[`game-onboarding`](../game-onboarding/README.md) owns the player tutorial and authored letter before installed-resource acquisition. That entry scope holds static package presentation and independent save-less practice sessions; it does not create the selected game's Runtime or defer an installed session's start. Enter admits ordinary acquisition. [`createGameFx`](../installed-game/fx/createGameFx.ts) initializes a fresh world during bootstrap or hydrates an existing save without starting it again.

Installed Game starts prepared and paused until its Board is ready with a closed menu, including after load, restore or reset. It keeps durable save admission closed through complete bootstrap and readiness; failed or interrupted bootstrap writes no save. Ordinary Board playback owns activation and resume. Automatic pacing discards elapsed pause or stall time completely; only explicit manual advance executes multiple requested steps.

Installed package and save persistence use the host-selected [`GameDirectoryStorage`](../game-catalog/service/GameDirectoryStorage.ts) and [`GameSaveStorage`](../game-persistence/service/GameSaveStorage.ts) Context capabilities. [`createInstalledGameFactoryFx`](../installed-game/fx/createInstalledGameFactoryFx.ts) retains those exact capabilities, live preferences, host lifecycle and diagnostics Clock, returning a fresh Worker Game for every creation. The Worker captures State and its committed sequence together; the host encodes and writes that snapshot and returns its durable receipt. Catalog, reset and failed-save recovery use the same selected stores. The factory owns creation policy; [`createGameEngineResourceServiceFx`](../installed-game/fx/createGameEngineResourceServiceFx.ts) still owns serialized acquisition, leases and terminal finalization. Storage selection changes neither save codecs nor the canonical Runtime and does not add package identity to Studio Board.

Ordinary session shutdown order is:

```text
retire host producers and stop Tick
→ stop new command admission and cancel uncommitted queued work
→ join protected commits and accepted host writes
→ flush or discard the latest stable Runtime as requested
→ acknowledge close without waiting for presentation
→ join accepted host diagnostic writes and terminate Worker
→ release host media and the owner scope
```

Fatal quiesce additionally closes transition subscriptions before final disposal so observers cannot keep processing after the first failure.

Concurrent cleanup callers join the same attempt. Failed ordinary final save freezes the underlying session for retry or explicit discard. Installed Game adds a terminal finalization boundary: it retains one critical error and blocks successors instead of retrying that session. Reset and Studio replacement use discard-only disposal.

Ordinary desktop Game and package-entry admission uses `GameEngineResourceFx.admitCurrentFx`: it joins accepted finalization before re-reading the exact active usable resource. Cancelling navigation interrupts only that admission waiter. `currentFx` deliberately also exposes a finalizing resource for trusted-close ownership; it does not authorize ordinary scene reuse or another Leave.

Action loaders bind their exact route abort signal to [`runActionRouteFx`](../application-shell/fx/runActionRouteFx.ts), including its animation wait and restore read/validation. Superseding navigation revokes that preparation without disposing the current Game or publishing a critical failure. [`readActionRouteFailureFn`](../application-shell/fn/readActionRouteFailureFn.ts) distinguishes expected route interruption from exact typed failure or a complete Cause. Once the installed service publishes `Finalizing`, its operation Scope retains settlement and navigation cancels only the waiter. Native close retains its provisional claim and readiness receipt under [`bootstrapRendererControlledCloseFx`](../application-runtime/fx/bootstrapRendererControlledCloseFx.ts); abandoning its terminal exit route also revokes preflight, so rejected close cannot later dispose a readmitted Board.

Failed bootstrap cleanup and save-recovery routes share [`FailedGameActionErrorPage`](../installed-game/ui/FailedGameActionErrorPage.tsx), which binds their exact failure visit to the existing retry controller and corresponding action text. It owns no Game or route admission.

## Changing this island?

Likely affected:

- Game Session creation, command admission, fail-stop and disposal.
- Tick order and fixed-step lifecycle owners.
- Production validation, cleanup, queueing and delivery.
- Runtime event, persistence, diagnostic and presentation consumers.
- Focused tests under `test/game-runtime`, `test/game-session`, `test/game-tick`, `test/game-persistence`, and the exact changed command owner.

Usually not affected:

- Portable Studio project persistence and Version object storage.
- Authored source parsing, compiler diagnostics or playable-directory admission/provenance.
- Pixi geometry and motion tuning unless the committed Runtime/Event projection changes.

If a Runtime schema changes, the last two groups can become affected through State, game-directory or renderer contracts. Follow the changed field rather than trusting this default.

Game and Studio inject the fixed `GameplaySpeedUpMultiplier` from `game-cheat` into `createGameSessionFx`, then `GameSessionLayerFx` and `TickLayerFx`. `TickLayerFx` reads the saved switches and converts the injected multiplier into a local monotonic cadence. Every due automatic wake, at normal or accelerated speed, advances at most one ordinary 100 ms step. The next cadence starts at that actual wake; all overdue time, including its fractional remainder, is discarded. No automatic path replays a real-time gap or accumulates simulation debt. `GameLoopLayerFx` uses Tick's next-delay result, compensates computation time, and waits on a positive timer between wakes so incoming worker messages can run. Overload slows playback. `advanceRuntimeElapsedFx` separately accepts explicit simulation-time budgets and retains its complete atomic fixed-step replay, including Studio's manual advance. Jobs, deliveries, Intervals and lifetimes keep their ordinary simulation-step logic; toggling speed-up never settles work. Generic sessions default to normal speed when no multiplier is supplied. No cached idle-runtime proof skips an admitted step. Tick reads no desktop clock or UI clock over the bridge. Manual pause and resume both reset its local cadence, and no observation cursor is persisted. The installed Game shell uses [`useGameMenuPlayback`](../game-menu/ui/useGameMenuPlayback.ts) to open Game Menu on native pause and stop automatic Tick through every menu phase until closure completes. The playable route also pauses its exact session on committed leave; other pages keep it paused until Board returns with a closed menu. GameLoop rejects superseded pause/resume requests across pending Tick or cadence rebasing. Studio has no such menu or route binding and retains its original playback mode.

Runtime item IDs, revisions, and job IDs use the injectable [`RuntimeIdentityFx`](../runtime-identity/context/RuntimeIdentityFx.ts) entropy source, backed by host UUIDs. Identity entropy stays separate from seeded gameplay Random so retries cannot reuse identities merely by replaying the same roll seed. Tokens remain opaque; saved identities are not rewritten.

`createGameSessionFx` captures the host's exact Effect Clock, Scheduler, Tick Clock and Runtime Identity capability at construction and provides them through the child runtime's bootstrap and retained Context. Both managed fiber entry points also select that Scheduler explicitly, including the first delegate that builds the cold Layer. Hydration, later commands, Tick, autosave and shutdown therefore retain the host's execution capabilities. Synchronous reads deliberately use Effect's synchronous scheduler while retaining the other host capabilities. The [Worker entry](../game-worker/worker/gameEngine.worker.ts) owns its MessageChannel scheduler until the server has drained; ordinary session callers retain their own scheduler. The session still owns its child runtime and Scope; other host services and registries are not inherited.

Apply/Receive owns the persisted per-item `interactionSequence` random-stream cursor. Successful interactions advance the binding owner's cursor atomically (source for Apply, target for Receive), including nested participant interactions; blocked retries and hydration retain it. It is history for the surviving identity, not input/production ownership, and does not restrict interaction reuse. Runtime and State item schemas carry it; `fromRuntimeFn` and `fromStateFx` preserve it while session revisions remain transient.

### Performance diagnostics

Internal gameplay operations use `Effect.fnUntraced`. Named `Effect.fn` spans remain at admitted command/query dispatch, canonical commit, Tick advance/step, and scoped session/runtime lifecycle boundaries. Typed domain failures and their exact UIDs remain intact; internal calls no longer add per-call spans or call/definition stack frames.

Installed games and Studio Board sessions emit `tick-performance` records correlated by `sessionId`. Desktop keeps them in the support-ready `~/.serakki/diagnostics/support.jsonl` stream (logger `serakki.game.performance`). Cloud composition injects no-op diagnostics and incident storage, so these observations produce no cloud logs, snapshots or upload requests. Runtime producers do not branch on the host. Tick aggregates numeric counters over wall-time windows of at least one second; diagnostic transport remains aggregated, without per-step diagnostic IPC, full-runtime serialization, or an extra sampling timer. Closing the diagnostic session detaches its listener. Diagnostic sink failures cannot stop gameplay.

- `windowMs`, `wakes`, `advances`, `failedAdvances`: elapsed observation window, loop wakes, actual replay calls, and rejected advances.
- `advanceMs`, `maxAdvanceMs`: summed and peak Tick work in the window, measured with the local monotonic Effect Clock. This includes runtime acquisition/replay/commit, excludes the observer callback, and does not measure GPU rendering.
- `maxWakeGapMs`: largest local monotonic gap between wakes, including prior work and host scheduling delay. Suspension behavior belongs to the local clock, and a large gap admits only one step. Large gaps with small advance cost point toward host scheduling rather than simulation cost.
- `simulationBudgetMs / windowMs`: achieved simulation-time budget per wall time; `speedMultiplier` is the selected effective multiplier at the last wake. A window spanning a toggle may contain both modes.
- `droppedWallMs`: time beyond the one admitted cadence interval at each due wake, at either normal or accelerated speed. An explicit pause/resume rebase discards its interval before observation and does not add it to this counter.
- `items`, `jobs`, `queuedJobs`: counts at the last wake's input snapshot, without copying that snapshot into the log.
- `reactionEvaluations`, `reactionAttempts`, `reactionWaves`, `reactionRejections`: work across committed fixed steps in that window, including bounded cascade rejections. They expose repeated evaluation cost without a dependency Planner or per-Reaction diagnostic stream.

For a slow Board, compare normal and accelerated windows for the same session and item population. High `maxAdvanceMs` points to Tick/runtime work; high wake gaps alone are not proof of a renderer/GPU bottleneck. Production animation frame timing is not included in these counters.

### Forced owner removal

[`forceRemoveRuntimeItemFx`](fx/forceRemoveRuntimeItemFx.ts) plans general forced removal on an explicit Runtime: cancel owned jobs/queue, consume aborted inputs, remove the root, return reservations before buffers, and reconcile any parent material job. [`discardRuntimeItemTreeFx`](fx/discardRuntimeItemTreeFx.ts) destroys only an idle passive ownership tree and returns exact loss facts. These operations never publish; the enclosing Runtime transaction commits state and all events together.

Hard Replace passes one fresh Board successor into this same cleanup owner: after exact identity removal, ordinary geometry/claims admit its captured cell before reservations and buffers return. Returns therefore see a real successor occupying that cell; no extra slot, transient fake claim or duplicated cleanup is needed. A failure abandons both identities and all cleanup facts.

The explicit Remove Outcome uses strict return capacity through this same cleanup owner; insufficient capacity rejects the complete operation. Lifetime never chooses removal policy implicitly. Speed-up changes neither removal nor Outcome policy. Removal, returns, authored output and facts remain within their enclosing unpublished transaction.


### Installed save slots

The existing Runtime Save mutex serializes autosave, manual snapshots and final flush. Installed-game storage keeps `current.serasave`, `manual.serasave`, `5-min.serasave`, `30-min.serasave`, and `4-hour.serasave` in the exact package directory. Desktop replaces a slot by renaming a temporary file; cloud writes the same opaque bytes directly to its account-scoped S3 object. Native modification time or S3 Last-Modified owns checkpoint age. Cloud first settles Current, then reads one fresh package inventory and batches writes to the exact due checkpoint paths; clearing batches all five removals. Manual saves and restore bypass checkpoint discovery. Its document-owned filesystem reuses one-hour operation grants while every inventory remains fresh; file sizes may change between writes. A failed native replacement leaves that slot's previous bytes and time intact. A save pass is not an aggregate transaction across slots: already-published slots may advance if a later checkpoint fails, and remaining due slots are retryable.

Autosave coalesces Runtime changes into bounded time windows, so continuous Tick progress cannot postpone saving indefinitely. Each save reads the latest committed Runtime under the same mutex; event-only transitions never request a save.

Explicit restore first pins and validates the selected bytes, then joins installed resource finalization with discard-only session shutdown, and replaces Current without checkpoint rotation. Reset removes the complete package save directory. No save slots are added to Studio Board persistence.

### Space definitions, instances and initialization

[`SpaceSchema`](../space/schema/SpaceSchema.ts) owns a named Space definition, with dimensions, a disabled-cell mask, initial Items and required Atmosphere. It has no ownership mode. [`readSpaceInstanceIdFn`](../space/fn/readSpaceInstanceIdFn.ts) derives one exact collision-free key for a global definition or an exact owning Item plus creating Space UID. Runtime/save `spaceUidByInstance` is the canonical initialized-instance inventory, mapping each key to its active definition. Item `inventories` owns creating-UID-to-instance bindings; there is no second ownership registry. Empty initialized instances remain valid.

[`resolveSpaceInstanceFx`](../space/fx/resolveSpaceInstanceFx.ts) resolves and initializes a global or Item-owned instance in the caller's unpublished draft. Repeated access reuses state. A dead owner cannot create an Inventory. [`planStartFx`](../game-start/fx/planStartFx.ts) initializes the explicit ordered `initialSpaceUids`, preserving unseen-room simulation from startup. It does not instantiate the complete catalogue. Every existing instance, global or Inventory, participates in Tick regardless of presentation. Hydration restores exact state and never repeats initialization.

[`resetSpaceRuntimeFx`](../space/fx/resetSpaceRuntimeFx.ts) explicitly rebuilds one instance from a selected definition, preserving its key and Inventory binding while changing its active definition. It destroys physical roots and complete input/job trees, queues, deliveries and selected Lines without refunds or terminal outputs. [`readRuntimeOwnershipClosureFn`](fn/readRuntimeOwnershipClosureFn.ts) is shared with Inventory destruction. Surviving remote deliveries targeting a removed producer return to their leased home cells. Other surviving instances retain exact state. Reset clears the target's Atmosphere override. Authored Atmosphere Outcomes use the same sparse per-instance selection/transition owner. Retargeted uniform fronts retain a bounded source palette plus at most one captured directional front, all in the ordinary State projection; same-target application preserves exact Runtime identity and progress. Source cycles continue sampling the canonical clock. Engine sampling reads this committed state through [`readSpaceAtmosphereFn`](../atmosphere/fn/readSpaceAtmosphereFn.ts). The renderer hydrates the portable Board environment through [`readBoardAtmosphereFn`](../game-scene/fn/readBoardAtmosphereFn.ts); both reuse [`readAtmosphereBlendFn`](../atmosphere/fn/readAtmosphereBlendFn.ts) for the bounded palette and captured front, preserving the caller-owned source identity.

[`readBoardGeometryFn`](fn/readBoardGeometryFn.ts) projects geometry only from an initialized instance's active definition; [`readBoardGeometryFx`](fx/readBoardGeometryFx.ts) rejects unavailable geometry through typed domain admission. [`isSpaceCellFn`](../space/fn/isSpaceCellFn.ts) is the shared bounds-and-mask predicate. There is no project-dimension or undefined-Space fallback. Geometry stays in loaded Config, never State; commit and hydration validation reject physical cells and leases outside the current usable shape without relocating or deleting identities.

### Item-owned Inventories

Preserving an Item ID preserves all its Inventory bindings through movement, storage, reservation and save/load. On one owner, outcomes and receiver transport selecting the same creating Space UID share a room; different owners or UIDs select independent rooms. A global operation using that definition selects its separate shared global instance.

[`destroyInventoriesFx`](../space/fx/destroyInventoriesFx.ts) integrates with permanent identity removal, passive subtree discard and Space reset. It recursively destroys room contents, input/job trees, deliveries originating there and nested owned rooms without refunds or interior lifecycle settlement. Returning deliveries with surviving homes settle at their exact leased cells. Detached-job callers retain pre-settlement ancestry. Captured work anchored in a destroyed instance stops. Destruction removes active metadata and invalid history, returning from a deleted current instance to the exact existing `start.currentSpaceUid` global instance, preserving its active definition and contents. Its optional evacuation receipt captures the lost room's active definition; removal/discard and Space-reset effects carry it to final event projection. Only the published view's destruction annotates the single final `CurrentSpaceChanged`; subsequent authored navigation still wins. Home safety is an authoring contract, not an engine search. No receipt enters Runtime or State.

Stable instance keys never recycle between owners. Callers check canonical initialized membership directly. Commit and hydration validation require valid active/creating definitions and exact live Inventory owner/key bindings, and validate every current/previous/Board/Delivery instance reference. No numeric ranges, allocation pool or recycled-address policy exists. Shape changes affect persistence, authoring/reference validation, Graph recipes, MCP and generated project schemas; ordinary local placement, simulation policy and unrelated global switches retain their owners.

### Space execution context validation

[`readSpaceExecutionContextIssuesFn`](../space/fn/readSpaceExecutionContextIssuesFn.ts) owns the shared Rule/input/Outcome compatibility policy used by Space authoring and engine validation. `checkSpaceExecutionStatesFn` reports unsupported definitions even without execution receipts; `assertRuntimeFx` rejects them at commit and hydration. [`assertSpaceExecutionContextFx`](../space/fx/assertSpaceExecutionContextFx.ts) also guards timer, Reaction and immediate-Line entry before eligibility or payment. `RuntimeInvalidError` retains the exact instance, active definition UID, relative path, reason and message through the existing session fail-stop/incident transport. No consumer treats an invariant violation as a false Rule or ordinary block. This validation changes neither scheduling nor Rule snapshot ownership.

### Space execution receipts

[`SpaceExecutionStateSchema`](../space/schema/SpaceExecutionStateSchema.ts) is the save-backed per-instance timer/Reaction state, separate from the initialized-instance catalogue. Only definitions with active consumers require a receipt. [`createSpaceExecutionStateFx`](../space/fx/createSpaceExecutionStateFx.ts) creates it during initialization/reset; hydration restores it exactly and [`checkSpaceExecutionStatesFn`](../space/fn/checkSpaceExecutionStatesFn.ts) rejects missing, orphaned or incompatible receipts without reinitialization. Reset keeps the instance key and mints a new opaque generation; recursive Inventory destruction removes those exact entries. [`readSpaceExecutionOriginFn`](../space/fn/readSpaceExecutionOriginFn.ts) projects the active definition's exact admitted reference cell, independently of viewed room and occupancy. [`advanceSpaceSchedulesFx`](../space/fx/advanceSpaceSchedulesFx.ts) uses the existing shared fixed-step schedule arithmetic, while mixed Reaction waves and one ordinary Tick publication remain with their existing owners. These changes affect Runtime/State admission, not the save codec or persistence transport.

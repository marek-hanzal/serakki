# Runtime and session map

This map covers the live-game island. `game-runtime` is the canonical mutable state owner; the neighboring roots own time, persistence, session execution, package lifecycle, and downstream facts. This README does not make them one domain.

Gameplay meaning remains in [`GAME.MD`](../../GAME.MD). Use [`DOMAIN_ATLAS.md`](../../DOMAIN_ATLAS.md) for the wider repository.

## `game-runtime`

Role: canonical mutable gameplay state.

Owns:

- `RuntimeSchema` and runtime validation.
- The one `SubscriptionRef<CommittedTransition>` store.
- Runtime Item identity, revision and aggregate reads.
- Atomic mutation and publication.

Public entrypoints:

- [`context/RuntimeStoreFx.ts`](context/RuntimeStoreFx.ts) — serialized store capability.
- [`fx/modifyRuntimeWithTransitionFx.ts`](fx/modifyRuntimeWithTransitionFx.ts) — mutation plus exact committed transition.
- [`fx/modifyRuntimeFx.ts`](fx/modifyRuntimeFx.ts) — result-only mutation surface.
- [`layer/GameRuntimeLayerFx.ts`](layer/GameRuntimeLayerFx.ts) — config plus fresh or hydrated Runtime composition, including the recursive Merge settlement capability used by Move and positioned Item outcomes.

Depends on:

- behavior: Item resolution/revision/location checks and Production Line/Input/Job/Delivery validation or cleanup.
- contracts: Game Config, Game Value, Item Definition, Item Location, Game Event and production state schemas.

Used by:

- Game Session, Tick, gameplay commands, save/hydration, diagnostics and presentation projections.
- Production operations that read or mutate the same Runtime transaction.

Important invariants:

- Every write resolves live facts, plans from one pinned snapshot, validates the complete candidate, then publishes once.
- Calculation builds a Runtime draft and ordered internal `EngineFact` receipts. The commit validates the complete draft, projects public events once against that final Runtime, then publishes both in the same `CommittedTransition`; events are never a second store. Event-time physical Space is captured by the emitting operation, including owner-based receipts and internally held losses. Projection carries it forward without resolving positions from the final Runtime; a multi-step replay may have moved or removed that owner. Transient event provenance is not stored in State. Successful removal operations emit `item:removed` with the complete terminal `RuntimeItem` snapshot. The snapshot follows the unpublished draft through the result/fact flow, so abandoned plans and rejected commits publish nothing. Presentation may retain the exact removed instance while its detail stays open; it never reconstructs terminal state from earlier renders or uses retained data as gameplay authority.
- Nested `RuntimeFx` reads inside a write default to the pinned pre-transition snapshot passed to the update. Explicit-snapshot operations scope nested reads to their own immutable input, so successive Tick lifecycle operations see earlier results without exposing their partially built candidates.
- Failure, interruption and an unchanged event-free result publish nothing.
- Runtime items may carry a transient `movementHoldId` owned by an exact player gesture. Item Interaction acquires/releases it through ordinary serialized writes; only the held identity's own Move reads it. Merge replacement preserves it, removal discards it, and State projection omits it. Hold bookkeeping preserves the gameplay revision and canonical location.
- Input and job/reserved material ancestry must terminate at a Board, Delivery or Terminal root. Aggregate validation rejects self and multi-item ownership cycles at commit and hydration, before an installed save restore can discard the current Game. Local owner/line/slot checks still report missing references independently.
- Physical queries own one [`item-location` reader](../item-location/fx/createItemPhysicalContextReaderFx.ts) bound to their exact pinned Runtime. Item and Job identity lookups are built separately on first ancestry use, after query candidate filters; direct roots and standalone location reads build neither index. The reader resolves every selected candidate, preserving late invariant failures, and is discarded after that query. It never caches physical origins or crosses a Runtime publication.
- Runtime owns optional `currentPlaylistUid`, preserved by State projection/hydration. Playlist outcomes select it in the same atomic draft as other outcomes; omission selects the global pool, repeated selection is a no-op, and audio observes the committed value without becoming gameplay authority.
- Runtime owns optional `previousSpace`, persisted by State projection/hydration. [`settleRuntimeNavigationFn`](fn/settleRuntimeNavigationFn.ts) records the final navigation of one command or complete fixed step; draft outcomes and receiver transport never write history. Tick settles each step before replaying the next under the same lock. Its outer publication preserves that already-settled history; ordinary commands settle history at commit. Previous Space resolution reads settled history from the operation snapshot.

Runtime and State carry `simpleMode`, an exact-save assistance choice. Generic new sessions and hydration default missing values to `false`; projection always writes the effective boolean. Installed Game bootstrap applies the current shared `SimpleModePreferences` default only for a new world, before publishing it; Continue and restored slots retain their saved choice. Studio, tutorial and authored public demos do not inherit this installed-player default. [`setSimpleModeFx`](fx/setSimpleModeFx.ts) changes only that Runtime in the ordinary transaction. Settings → Game edits it directly; production, merge admission, Tick and cheats do not read it.

Runtime and State also carry monotonic `entrySeen`: omission means false and projection writes the effective boolean. [`acknowledgeGameEntryFx`](fx/acknowledgeGameEntryFx.ts) atomically returns true only for its first false→true commit; repeated acknowledgements retain the exact Runtime. The installed player's first ready Board admits it through the ordinary Game command/save boundary. It acknowledges tutorial and authored letter for that save; the global tutorial preference and Settings never clear it. Hydration preserves it, while a new game starts false. Gameplay, Tick and Studio authoring do not inspect this receipt.

## Neighboring owners

| Domain | Owns | Start at |
| --- | --- | --- |
| `game-event` | Internal transition receipts, strict downstream event vocabulary and final projection | [`../game-event/fn/projectCommittedEngineFactsFn.ts`](../game-event/fn/projectCommittedEngineFactsFn.ts) |
| `simulation-time` | Fixed simulation quantum | [`../simulation-time/constant/SimulationStepMs.ts`](../simulation-time/constant/SimulationStepMs.ts) |
| `game-time` | Game-minute scalar, fixed-step clock calculation and derived period/phase enums | [`../game-time/fn/readGameTimeFn.ts`](../game-time/fn/readGameTimeFn.ts), [`../game-time/fn/advanceGameTimeFn.ts`](../game-time/fn/advanceGameTimeFn.ts) |
| `game-tick` | Elapsed budget, fixed-step replay, lifecycle order and loop | [`../game-tick/fx/advanceRuntimeStepFx.ts`](../game-tick/fx/advanceRuntimeStepFx.ts) |
| `item-schedule` | Optional periodic admission, lifetime across storage, enable evaluation and atomic owner/material expiry | [`../item-schedule/fx/advanceItemSchedulesFx.ts`](../item-schedule/fx/advanceItemSchedulesFx.ts) |
| `item-terminal` | Shared atomic identity removal and terminal Output | [`../item-terminal/fx/settleTerminalItemRuntimeFx.ts`](../item-terminal/fx/settleTerminalItemRuntimeFx.ts) |
| `game-persistence` | Serializable State, hydration, save codec and autosave | [`../game-persistence/schema/StateSchema.ts`](../game-persistence/schema/StateSchema.ts) |
| `game-session` | One Runtime/Tick/save scope, command admission, subscriptions and fail-stop | [`../game-session/fx/createGameSessionFx.ts`](../game-session/fx/createGameSessionFx.ts) |
| `playable-game` | Package-independent Game capability, semantic Resource catalog and URLs | [`../playable-game/type/PlayableGame.ts`](../playable-game/type/PlayableGame.ts) |
| `installed-game` | Directory/save bootstrap, scoped resource URLs, recovery, incident and finalization | [`../installed-game/fx/createGameEngineResourceServiceFx.ts`](../installed-game/fx/createGameEngineResourceServiceFx.ts) |

## Dependency shape

The module graph is acyclic; this domain-level island is not.

- `game-runtime ↔ production-{line,input,job,delivery}` is real behavior coupling. Runtime validation and identity cleanup call exact production operations; production resolves and mutates the canonical Runtime. Do not describe either side as globally upstream.
- `game-runtime → item-location` includes behavior for aggregate location checks. Physical ancestry reads import Runtime's exact Item reader in the reverse behavior direction; pure location calculations also accept `RuntimeSchema` through type-only edges.
- `game-runtime ↔ game-event` crosses at different layers. Runtime owns publication and imports event contracts; event projection may read already-committed Runtime facts. Events stay downstream truth.
- `game-session → game-runtime + game-tick + game-persistence` is lifecycle composition. Those owners do not import Game Session.
- `installed-game → playable-game → game-session` is the live capability direction. Package identity never enters Game Session.
- `game-tick → production-delivery + production-job + item-schedule` is orchestration. Those lifecycle owners cannot import Tick's clock, replay or loop.

See [`../production-line/README.md`](../production-line/README.md) for the production half of the behavior cluster.

## Canonical flow

```text
GameConfig or State
→ GameRuntimeLayerFx
→ GameSessionLayerFx (Runtime + Tick)
→ createGameSessionFx (commands + subscriptions + save + disposal)
→ PlayableGame (resources and presentation guard)
→ InstalledGame (Directory/save identity and process lifecycle)
```

Runtime commits are immediate. Tick, persistence, diagnostics, audio and Pixi observe committed facts and may lag without becoming truth.

Runtime owns required `time`, expressed in game minutes and projected unchanged to/from State. Fresh Runtime reads `config.start.time`. Tick imports `game-time` behavior to advance it once at the end of each successful fixed step, including idle worlds; lifecycle operations retain step-start time. `game-time` imports the immutable simulation quantum, owns the scalar and standalone period/phase enum value contracts, and derives facts from an explicit time input without reading Runtime or maintaining another store. Renderer lighting and authored condition admission remain unchanged by this preparation.

[`game-onboarding`](../game-onboarding/README.md) owns the player tutorial and authored letter before installed-resource acquisition. That entry scope holds static package presentation and independent save-less practice sessions; it does not create the selected game's Runtime or defer an installed session's start. Enter admits ordinary acquisition. [`createGameFx`](../installed-game/fx/createGameFx.ts) initializes a fresh world during bootstrap or hydrates an existing save without starting it again.

Installed Game starts paused until its Board mounts with a closed menu, including after load, restore or reset. It keeps durable save admission closed through complete bootstrap, including initial world creation and diagnostics acquisition; failed or interrupted bootstrap writes no save. Ordinary Board playback owns resume and elapsed-time rebasing; introduction reading needs no separate paused-session policy.

Installed package and save persistence use the host-selected [`GameDirectoryStorage`](../game-catalog/service/GameDirectoryStorage.ts) and [`GameSaveStorage`](../game-persistence/service/GameSaveStorage.ts) Context capabilities. [`createInstalledGameFactoryFx`](../installed-game/fx/createInstalledGameFactoryFx.ts) retains those exact capabilities and the host Clock/Runtime Identity, returning a fresh Game for every creation. Catalog, reset and failed-save recovery use the same selected stores. The factory owns creation policy; [`createGameEngineResourceServiceFx`](../installed-game/fx/createGameEngineResourceServiceFx.ts) still owns serialized acquisition, leases and terminal finalization. Storage selection changes neither save codecs nor the canonical Runtime and does not add package identity to Studio Board.

Ordinary session shutdown order is:

```text
stop Tick
→ stop command producers
→ flush or discard the latest stable Runtime as requested
→ release the owner scope, subscriptions and runtime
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

Game and Studio inject the fixed `GameplaySpeedUpMultiplier` from `game-cheat` into `createGameSessionFx`, then `GameSessionLayerFx` and `TickLayerFx`. `TickLayerFx` reads the saved switches and converts the injected multiplier into the wall cadence. Each accelerated wake advances at most one ordinary 100 ms step and drops overdue accelerated wall-time debt. `GameLoopLayerFx` uses Tick's next-delay result, compensates computation time, and yields between wakes; overload slows playback instead of creating catch-up batches. Normal gameplay replays at most 10 minutes per observed elapsed gap and immediately discards any excess. `advanceRuntimeElapsedFx` accepts simulation time only. Jobs, deliveries, Intervals and lifetimes keep their ordinary simulation-step logic; toggling speed-up never settles work. Generic sessions default to normal speed when no multiplier is supplied. Every due fixed step is replayed; no cached idle-runtime proof skips future steps. Desktop injects `TickClockFx` backed by one native main-process clock. It freezes during system suspend or screen lock and excludes their combined span after both conditions end; every wake reads main through preload before admitting elapsed time, independently of renderer power notifications. The same capability is retained by Installed Game factory, Studio Board owner and Game Session. Manual pause rebases this clock without changing the host pause policy. The installed Game shell uses [`useGameMenuPlayback`](../game-menu/ui/useGameMenuPlayback.ts) to open Game Menu on native pause and stop automatic Tick through every menu phase until closure completes. The playable route also pauses its exact session on committed leave; other pages keep it paused until Board returns with a closed menu. GameLoop rejects superseded pause/resume requests across pending Tick or clock rebasing. Studio has no such menu or route binding and retains its original playback mode.

Runtime item IDs, revisions, and job IDs use the injectable [`RuntimeIdentityFx`](../runtime-identity/context/RuntimeIdentityFx.ts) entropy source, backed by host UUIDs. Identity entropy stays separate from seeded gameplay Random so retries cannot reuse identities merely by replaying the same roll seed. Tokens remain opaque; saved identities are not rewritten.

`createGameSessionFx` captures the host's exact Effect Clock, Tick Clock and Runtime Identity capability at construction and provides them through the child runtime's bootstrap and retained Context. Hydration, later commands, synchronous reads, Tick and autosave therefore use the same selected host capabilities. The session still owns its child runtime and Scope; other host services and registries are not inherited.

Merge owns the persisted per-item `mergeSequence` random-stream cursor. Successful source merges advance it atomically, including nested participant depletion rolls; blocked retries and hydration retain it. It is history for the surviving identity, not input/production ownership, and does not restrict merge reuse. Runtime and State item schemas carry it; `fromRuntimeFn` and `fromStateFx` preserve it while session revisions remain transient.

### Performance diagnostics

Installed games and Studio Board sessions emit `tick-performance` records correlated by `sessionId`. Desktop keeps them in the support-ready `~/.serakki/diagnostics/support.jsonl` stream (logger `serakki.game.performance`). Cloud composition injects no-op diagnostics and incident storage, so these observations produce no cloud logs, snapshots or upload requests. Runtime producers do not branch on the host. Tick aggregates numeric counters over wall-time windows of at least one second; diagnostic transport remains aggregated, without per-step diagnostic IPC, full-runtime serialization, or an extra sampling timer. Closing the diagnostic session detaches its listener. Diagnostic sink failures cannot stop gameplay.

- `windowMs`, `wakes`, `advances`, `failedAdvances`: elapsed observation window, loop wakes, actual replay calls, and rejected advances.
- `advanceMs`, `maxAdvanceMs`: summed and peak Tick work in the window, measured with Effect Clock. This includes runtime acquisition/replay/commit, excludes the observer callback, and does not measure GPU rendering.
- `maxWakeGapMs`: largest simulation-clock gap between wakes, including prior work and host scheduling delay but excluding desktop system sleep and screen lock. Large gaps with small advance cost point toward host/main-thread scheduling rather than replay cost.
- `simulationBudgetMs / windowMs`: achieved simulation-time budget per wall time; `speedMultiplier` is the selected effective multiplier at the last wake. A window spanning a toggle may contain both modes.
- `droppedWallMs`: observed time above the 10-minute cap, plus overdue accelerated time discarded to prevent catch-up bursts. Explicit native pause spans never enter this counter because they are excluded from the simulation clock.
- `items`, `jobs`, `queuedJobs`: counts at the last wake's input snapshot, without copying that snapshot into the log.

For a slow Board, compare normal and accelerated windows for the same session and item population. High `maxAdvanceMs` points to Tick/runtime work; high wake gaps alone are not proof of a renderer/GPU bottleneck. Production animation frame timing is not included in these counters.

### Forced owner removal

[`forceRemoveRuntimeItemFx`](fx/forceRemoveRuntimeItemFx.ts) plans general forced removal on an explicit Runtime: cancel owned jobs/queue, consume aborted inputs, remove the root, return reservations before buffers, and reconcile any parent material job. [`discardRuntimeItemTreeFx`](fx/discardRuntimeItemTreeFx.ts) destroys only an idle passive ownership tree and returns exact loss facts. [`placeRuntimeItemBestEffortFx`](../item-placement/fx/placeRuntimeItemBestEffortFx.ts) returns the exact item identity when a cell is available and reports explicit capacity overflow otherwise. These operations never publish; the enclosing Runtime transaction commits state and all events together.

Lifetime kill-switch reaches this policy through [`item-terminal/settleTerminalItemRuntimeFx`](../item-terminal/fx/settleTerminalItemRuntimeFx.ts); ordinary removal, merge, queued cancellation, job completion and loose-kill retain their strict placement semantics. Speed-up does not select removal policy. Terminal Output resolves from the original operation snapshot and follows returns in the same transaction.


### Installed save slots

The existing Runtime Save mutex serializes autosave, manual snapshots and final flush. Installed-game storage keeps `current.serasave`, `manual.serasave`, `5-min.serasave`, `30-min.serasave`, and `4-hour.serasave` in the exact package directory. Desktop replaces a slot by renaming a temporary file; cloud writes the same opaque bytes directly to its account-scoped S3 object. Native modification time or S3 Last-Modified owns checkpoint age. Cloud first settles Current, then reads one fresh package inventory and batches writes to the exact due checkpoint paths; clearing batches all five removals. Manual saves and restore bypass checkpoint discovery. Its document-owned filesystem reuses one-hour operation grants while every inventory remains fresh; file sizes may change between writes. A failed native replacement leaves that slot's previous bytes and time intact. A save pass is not an aggregate transaction across slots: already-published slots may advance if a later checkpoint fails, and remaining due slots are retryable.

Autosave coalesces Runtime changes into bounded time windows, so continuous Tick progress cannot postpone saving indefinitely. Each save reads the latest committed Runtime under the same mutex; event-only transitions never request a save.

Explicit restore first pins and validates the selected bytes, then joins installed resource finalization with discard-only session shutdown, and replaces Current without checkpoint rotation. Reset removes the complete package save directory. No save slots are added to Studio Board persistence.

### Authored template initialization and space dimensions

New-game start applies `start.spaces` references through [`applyBoardTemplateRuntimeFx`](../board-template/fx/applyBoardTemplateRuntimeFx.ts), the same explicit-snapshot operation used by [`applyBoardTemplateFx`](../board-template/fx/applyBoardTemplateFx.ts) to atomically replace the current board. It destroys that space’s physical roots and their complete input/job ownership trees, including queues, deliveries and selected lines, without refunds or outputs. Rooms owned by removed identities are recursively destroyed; other surviving spaces retain their exact state. Autofill only admits material from the producer’s home space. If a producer travelled after admission, a surviving remote delivery targeting the reset owner returns to its leased home cell.

[`readPhysicalRootOriginFn`](../item-location/fn/readPhysicalRootOriginFn.ts) identifies the home origin of Board, Delivery and departed Terminal roots; internally owned items have no origin of their own. [`readRuntimeOwnershipClosureFn`](fn/readRuntimeOwnershipClosureFn.ts) follows Item-to-input, Item-to-Job and Job-to-material edges from the chosen roots. Template reset and Inventory destruction share that traversal while retaining their separate space-selection and cleanup policies.

Runtime and State store `templateUidBySpace`, never dimensions. [`readBoardSizeFn`](fn/readBoardSizeFn.ts) resolves each active UID from loaded configuration, with project dimensions for unmapped spaces. Start assignments do not override saved active identities. Hydration never re-expands template contents or compares existing coordinates with current geometry. New placement admission, scene and camera consume the active template dimensions; aggregate checks retain structural identity, occupancy and job/unit integrity.

### Item-owned Inventories

Inventory is the shorter name for an item-owned numeric Space, not a separate storage primitive.

[`space/resolveInventoryFx`](../space/fx/resolveInventoryFx.ts) owns lazy allocation and initialization in the caller's unpublished draft. Runtime Item and State Item carry an `inventories` record from creating template UID to numeric Space; existing `templateUidBySpace` owns active geometry and may change independently. There is no separate ownership registry. Allocation reserves every authored literal and occupied current/snapshot address. Outcome application passes the exact definition owner; receiver transport passes its target. A dead owner cannot create an Inventory Space. On one owner, outcomes and receiver transport referencing the same template reuse one room regardless of order; distinct template UIDs receive distinct rooms. Same-ID replacement explicitly preserves the bindings.

[`destroyInventoriesFx`](../space/fx/destroyInventoriesFx.ts) integrates with permanent identity removal, passive subtree discard and template replacement. It destroys room contents, complete input/job trees, deliveries originating there and nested owned rooms, without interior lifecycle settlement or refunds. Already returning deliveries with surviving homes settle at their exact leased cells when destruction removes their return origins. Detached-job callers pass their pre-settlement ancestry explicitly. Captured input, unit, job and outcome work stops when its identity or room was destroyed. Destruction removes active-template metadata, clears invalid history, and falls back from a deleted current room to surviving history or configured start. [`isSpaceRetainedFn`](../space/fn/isSpaceRetainedFn.ts) compares owner identity across snapshots so recycled numbers cannot retain old navigation references.

[`checkInventoriesFn`](../space/fn/checkInventoriesFn.ts) checks unique bindings, separation from authored addresses and existing template initialization at commit and hydration. Shape changes affect persistence, destination authoring, template-reference validation, graph recipe projections and generated project schema. Ordinary placement geometry, global switches and unrelated fixed spaces retain their existing owners.

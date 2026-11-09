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
- [`context/RuntimeItemIndexFx.ts`](context/RuntimeItemIndexFx.ts) — derived Item identity and Board membership, acquired by [`fx/createRuntimeItemIndexFx.ts`](fx/createRuntimeItemIndexFx.ts) once per Runtime layer.
- [`context/RuntimeValidationFx.ts`](context/RuntimeValidationFx.ts) — session-owned evidence that an exact immutable Runtime passed its invariant checks under one exact Config, acquired by [`fx/createRuntimeValidationFx.ts`](fx/createRuntimeValidationFx.ts).

- [`fx/modifyRuntimeWithTransitionFx.ts`](fx/modifyRuntimeWithTransitionFx.ts) — mutation plus exact committed transition.
- [`fx/modifyRuntimeFx.ts`](fx/modifyRuntimeFx.ts) — result-only mutation surface.
- [`layer/GameRuntimeLayerFx.ts`](layer/GameRuntimeLayerFx.ts) — config plus fresh or hydrated Runtime composition, including the Apply/Receive contact capability used by Move outcomes without a static dispatcher cycle.

Depends on:

- behavior: Item resolution/revision/location checks and Production Line/Input/Job validation or cleanup.
- contracts: Game Config, Game Value, Item Definition, Item Location, Game Event and production state schemas.

Used by:

- Game Session, Tick, gameplay commands, save/hydration, diagnostics and presentation projections.
- Production operations that read or mutate the same Runtime transaction.

Important invariants:

- Config and save admission canonicalize Counter numbers to hundredths and game time to ten-thousandths before gameplay reads. [`fromStateFx`](../game-persistence/fx/fromStateFx.ts) admits the original saved receipt; [`fromConfigFx`](fx/fromConfigFx.ts) admits the initial clock. [`checkRuntimeFx`](fx/checkRuntimeFx.ts) and [`checkCounterStatesFn`](../counter/fn/checkCounterStatesFn.ts) verify canonical candidate values without transforming them. Precision normalization never clamps a restored Counter to its saved effective bounds or reapplies Item defaults.
- Every living Runtime Item owns one Board location: `{ space, position: { x, y } }`, with the exact Space instance ID for both global and Inventory Boards. Candidate validation checks exact identities, Board geometry and occupancy, Inventory bindings, Jobs and owner-local state. There are no Input/Delivery/Reserved populations or material ownership cycles.
- Successful Production start destroys the complete disjoint Board material cohort and its Inventories, and creates an already-paid Job atomically. Failure publishes no partial payment or destruction. Runtime/State retain no consumed cohort or journal; active Job validation never requires spent identities. Completion, cancellation and blocked output retry neither charge nor refund. Material sources may own Jobs; consumption uses the same destructive cleanup as Remove and aborts their paid work without refunds or completion Outcomes. Live Run while still pauses/resumes work, including ordinary shared tool Conditions and any matching replacement.
- Every write resolves live facts, plans from one pinned snapshot, validates the candidate, then publishes once. Direct diagnostics and admission without a proven predecessor run every checker. The Runtime layer shares one weak validation receipt owner between initial admission and commits; only a successful check issues evidence for the exact Runtime and Config. Valid successors share weak Item-local proofs under that Config, avoiding a fresh full-population Set per Tick; unchanged Item objects remain locally valid independently of their surrounding world. The exact same Item array reuses its local proofs without another population walk; Space registry and navigation changes still invalidate their independent global checks. Failed drafts contribute no proofs. Unstarted bootstrap has no evidence. No evidence enters Runtime, State or events.
- Incremental commit checks new Item object references in candidate order for Counter and Schedule state. Reuse relies on immutable snapshots under the same Config, never matching IDs alone. An identical Item at the same ordinal in a successful predecessor needs neither another local-proof lookup nor registration; moved or changed references retain the ordinary proof path. Successful registration consumes the scope’s newly checked references directly, without a second Item-array scan; a rejected candidate hands off no proofs, and an empty local scope still issues the exact Runtime receipt. Candidate checks read Board identity, location, occupancy and geometry, Jobs, Inventory bindings and current/previous instances through their exact owners. Changed structural inputs rerun the corresponding complete check. Under the same successful predecessor and Config, an identical Jobs array reuses validation only when every Item ID and definition reference remains at its ordinal. An identical Atmosphere map reuses validation only with the identical initialized-instance registry. Otherwise those checks remain complete. Complete diagnostics and atomic publication remain authoritative; no ancestry resolver, input-ownership cycle check, dependency graph or mutation journal exists.
- Calculation builds a Runtime draft and ordered internal `EngineFact` receipts. The commit validates the complete draft, projects public events once against that final Runtime, then publishes both in the same `CommittedTransition`; events are never a second store. Event-time physical Space is captured by the emitting operation, including owner-based receipts. Projection carries it forward without resolving positions from the final Runtime; a multi-step replay may have moved or removed that owner. Transient event provenance is not stored in State. Successful removal operations emit `item:removed` with the complete terminal `RuntimeItem` snapshot. The snapshot follows the unpublished draft through the result/fact flow, so abandoned plans and rejected commits publish nothing. The Worker retains that exact terminal subject for an open Detail and projects its semantic values; Runtime Items never cross into presentation. UI neither reconstructs terminal state from earlier renders nor treats the retained Detail as gameplay authority.
- Nested `RuntimeFx` reads inside a write default to the pinned pre-transition snapshot passed to the update. Explicit-snapshot operations scope nested reads to their own immutable input, so successive Tick lifecycle operations see earlier results without exposing their partially built candidates.
- Failure, interruption and an unchanged event-free result publish nothing.
- Public Item lifecycle projection suppresses birth, expiry and removal for identities born and retired entirely within one publication. Earlier draft operations still see those identities and their effects; Move and Apply/Receive retain their own causal projection. Presentation and audio receive only the coalesced public facts.
- Public Counter changes likewise omit identities absent from both the previous and final Runtime; changes for identities present at either boundary retain their operation order.
- Runtime Items may carry transient `itemHoldId`; [`fn/isItemAvailableFn.ts`](fn/isItemAvailableFn.ts) owns action eligibility and [`fx/assertItemAvailableFx.ts`](fx/assertItemAvailableFx.ts) owns expected refusal for chosen actions. Item Interaction alone acquires/releases exact tokens through serialized writes. Material/readiness/Order/interaction/Move admission and concrete mutations share that authority. Physical queries/occupancy retain held Items; passive clocks continue. Job completion waits; held Interval pulses skip actions without catch-up. Containing Space destruction/reset has lifecycle priority and discards the hold. Hold bookkeeping preserves revision/location and State omits it; no independent lock store exists.

- Physical queries read the actual Board location of each identity in their pinned Runtime. The current-space/background scope selects autonomous execution only, not a smaller query population. Independent Inventory Boards retain their ordinary query-visible contents.
- The Runtime layer owns one optional [Item index](context/RuntimeItemIndexFx.ts), weakly keyed by exact immutable Item arrays. Prepared ID ordinals and per-Space membership are lookup data, never validity evidence or a second Runtime. Current values always come from the exact supplied array. Unknown layouts retain their ordinary scan/preparation path; old snapshots and abandoned drafts stay isolated. Board actor selection reuses prepared per-Space ordinals or lazily prepares just its requested Space cohort in the same weak owner; it never forces a full identity index.
- Committed event projection borrows already prepared unique ordinals for each exact endpoint. When that data is unavailable it keeps the ordinary membership scan and the final lookup's last-occurrence semantics.
- The same preparation owner weakly keys structural Job owner/execution membership by the exact immutable Jobs array. It retains at most one requested owner cohort, replacing it on a miss. This is lookup data only, not proof of Runtime validity.
- Worker publication shares lazy [Space candidate preparation](../item-query/fx/createItemQueryCandidatesFx.ts) per exact snapshot. Queries select Board populations in stable Runtime order; global queries inspect the complete population. Pattern reuses a lazy Board-cell index in that snapshot. Mismatched preparation is ignored; one-shot queries use exact current-array Space ordinals or their ordinary scan without constructing another candidate owner. No evaluated query result survives the read.
- Runtime owns optional `currentPlaylistUid`, preserved by State projection/hydration. Absence means silence; only new Runtime creation selects optional `music.defaultPlaylistUid`, and restore never reapplies it. Playlist outcomes select it in the same atomic draft as other outcomes; each Outcome requires an actual playlist UID, repeated selection is a no-op, and audio observes the committed value without becoming gameplay authority.
- Counter state is strict `{ value, min?, max? }` per project catalogue UID in Runtime and State. [`checkCounterStatesFn`](../counter/fn/checkCounterStatesFn.ts) checks catalogue references and each actual entry's own bounds and value, independent of Item initial equipment. [`applyCounterChangesFx`](../counter/fx/applyCounterChangesFx.ts) saturates at those instance bounds and treats absence as a no-op. Contiguous Counter leaves prepare each live value, revision and nested fact in order, then pin one fresh Item array before the next non-Counter operation. Identity lookup uses the original pinned layout; mutable scratch never becomes an index key. UI reads the actual set and limits; Config supplies names only. Hydration preserves saved bounds without any implicit settlement.
- Runtime owns optional `previousSpace`, persisted by State projection/hydration. [`settleRuntimeNavigationFn`](fn/settleRuntimeNavigationFn.ts) records the final navigation of one command or complete fixed step; draft outcomes and receiver transport never write history. Tick settles each step before replaying the next under the same lock. Its outer publication preserves that already-settled history; ordinary commands settle history at commit. Previous Space resolution reads settled history from the operation snapshot.

Simple mode and active cheat permission belong to shared application preferences, never Runtime or State. Installed Game bootstrap reads both for new and restored worlds; [`bindInstalledGamePreferencesFx`](../installed-game/fx/bindInstalledGamePreferencesFx.ts) forwards accepted changes for the exact Game lifetime. The Worker reads Simple mode for structural drag candidates only; it never changes simulation admission. Engine cheat commands and Tick read the explicit live [`CheatModeFx`](context/CheatModeFx.ts) supplied through Runtime/Session construction. Runtime and State retain only monotonic `cheats.everEnabled` and the per-save `speedUpGameplay` option. Every enabled preference observation records provenance through [`markCheatsEnabledFx`](../game-cheat/fx/markCheatsEnabledFx.ts); disabling cheats or restoring a save cannot clear that history or grant permission. Studio, tutorial and authored demos keep explicit isolated session inputs.

Runtime and State also carry monotonic `entrySeen`: omission means false and projection writes the effective boolean. [`acknowledgeGameEntryFx`](fx/acknowledgeGameEntryFx.ts) atomically returns true only for its first false→true commit; repeated acknowledgements retain the exact Runtime. The installed player's first ready Board admits it through the ordinary Game command/save boundary. It acknowledges tutorial and authored letter for that save; the global tutorial preference and Settings never clear it. Hydration preserves it, while a new game starts false. Gameplay, Tick and Studio authoring do not inspect this receipt.

[createJobRunnableSnapshotFx](../production-job/fx/createJobRunnableSnapshotFx.ts) shares the supplied Item index for Tick continuation and Worker Board publication. The first Job read lazily prepares identity ordinals; the Job snapshot itself does no preparation without Jobs. Standalone calls own a local fallback. Each capability accepts only its exact Runtime, reads current Item values through the canonical owner/Production reader, and reevaluates live Run while Conditions. It retains no Item-value map or gate results. Runtime validation and Job credit/settlement order are unchanged.

[checkRuntimeFx](fx/checkRuntimeFx.ts) skips Job-owner preparation when the existing Runtime receipt proves unchanged Job inputs. Otherwise the optional Item index prepares only referenced owners, pinned to the exact Runtime; [checkRuntimeJobsFn](../production-job/fn/checkRuntimeJobsFn.ts) checks every entry and preserves diagnostic order and first-occurrence identity rules. Direct checks without a proven predecessor remain complete; indexless calls or mismatched owner preparation scan all owners. No separate Job-validity receipt or Item-value cache is added.

When scoped Job work selects the step-start Item cohort, Item timers reuse that local selection. Every captured ordinal is verified against the exact current draft before use; indexless and duplicate-ID fallbacks keep ordinary resolution behavior.

## Neighboring owners

| Domain | Owns | Start at |
| --- | --- | --- |
| `game-event` | Internal transition receipts, strict downstream event vocabulary and final projection | [`../game-event/fn/projectCommittedEngineFactsFn.ts`](../game-event/fn/projectCommittedEngineFactsFn.ts) |
| `simulation-time` | Fixed simulation quantum | [`../simulation-time/constant/SimulationStepMs.ts`](../simulation-time/constant/SimulationStepMs.ts) |
| `game-time` | Game-minute scalar and fixed-step clock calculation | [`../game-time/schema/GameTimeSchema.ts`](../game-time/schema/GameTimeSchema.ts), [`../game-time/fn/advanceGameTimeFn.ts`](../game-time/fn/advanceGameTimeFn.ts) |
| `game-tick` | One-step automatic pacing, explicit manual budgets and lifecycle order | [`../game-tick/fx/advanceRuntimeStepFx.ts`](../game-tick/fx/advanceRuntimeStepFx.ts) |
| `item-schedule` | Independent periodic Intervals on living Board identities and atomic timer actions | [`../item-schedule/fx/advanceItemSchedulesFx.ts`](../item-schedule/fx/advanceItemSchedulesFx.ts) |
| `game-persistence` | Serializable State, hydration, save codec and autosave | [`../game-persistence/schema/StateSchema.ts`](../game-persistence/schema/StateSchema.ts) |
| `game-session` | One Runtime/Tick/save scope, command admission, subscriptions and fail-stop | [`../game-session/fx/createGameSessionFx.ts`](../game-session/fx/createGameSessionFx.ts) |
| `game-worker` | Finite process contract, session lifecycle and bounded projection publication | [`../game-worker/README.md`](../game-worker/README.md) |
| `playable-game` | Package-independent Worker client, static Resource catalog and URLs | [`../playable-game/type/PlayableGame.ts`](../playable-game/type/PlayableGame.ts) |
| `installed-game` | Directory/save bootstrap, scoped resource URLs, recovery, incident and finalization | [`../installed-game/fx/createGameEngineResourceServiceFx.ts`](../installed-game/fx/createGameEngineResourceServiceFx.ts) |

## Dependency shape

The module graph is acyclic; this domain-level island is not.

- `game-runtime ↔ production-input + production-job` is real behavior coupling. Runtime validation and identity cleanup call exact production operations; production resolves and mutates the canonical Runtime. Do not describe either side as globally upstream.
- `game-runtime → item-location` composes the canonical Board location value contract and grid occupancy calculations. Query and schedule owners read each Item's Board cell directly; there is no reverse physical-ancestry behavior edge.
- `game-runtime ↔ game-event` crosses at different layers. Runtime owns publication and imports event contracts; event projection may read already-committed Runtime facts. Events stay downstream truth.
- `game-session → game-runtime + game-tick + game-persistence` is lifecycle composition. Those owners do not import Game Session.
- `installed-game → game-worker client` and `game-worker server → game-session` are separate process-side behavior edges. Playable Game exposes the client plus host media. Package identity never enters Game Session, and no Runtime execution capability enters the renderer.
- `game-tick → production-job + item-schedule` is orchestration. Those lifecycle owners cannot import Tick's clock, replay or loop. Only Production owns Jobs; Intervals compose the shared Condition evaluator and direct Outcome operations.
- Scheduling fuses one due, unconditional single-Counter sequence with its clock write. Other due sequences of unconditional Counter leaves can share the private Item array when the timer gate is absent or reads only Self through one Counter or HasCounter Rule. These pulses resolve every leaf before applying any, reuse [`prepareCounterChangeFx`](../counter/fx/prepareCounterChangeFx.ts) in authored order, and expose the latest Self value to the next pulse. Fusion requires an initialized origin and agreement with the ordinary Counter slot on the pinned layout. Any other Outcome pins the accumulated clock and Counter writes before reading the Runtime. The scheduler publishes remaining clock and Counter writes when the schedule phase returns. Each write after a pin takes a fresh copy.

See [`../production/README.md`](../production/README.md) for the production half of the behavior cluster.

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

Runtime commits are immediate. Worker Tick, persistence and diagnostics observe committed facts. Audio and Three.js consume bounded semantic publications and may lag without becoming truth.

[`replayRuntimeStepsFx`](../game-tick/fx/replayRuntimeStepsFx.ts) owns the background rotation, using [`selectSimulationSpacesFn`](../game-tick/fn/selectSimulationSpacesFn.ts) and the code-only [`BackgroundSimulationWindowMs`](../game-tick/constant/BackgroundSimulationWindowMs.ts). Runtime/State preserve only `spaceSimulationCursor`, the next slot; initialization, navigation and destruction maintain no second membership registry. Each step freezes current instance plus one stable ID-hashed slot. [`advanceRuntimeStepFx`](../game-tick/fx/advanceRuntimeStepFx.ts) and its local phases accept an explicit owner scope; standalone omission means all owners. Production replay always supplies its selected set. [`readRuntimeSpaceItemsFx`](fx/readRuntimeSpaceItemsFx.ts) reuses direct-root membership topology and reads Board locations from the exact snapshot. The scope selects execution, never a smaller Runtime for queries. Every visit earns 100 ms, with no entry catch-up. Job/Item timer credit uses step-start physical ownership. Other instances' direct effects and cleanup still finish atomically. World time remains global; local Atmosphere transition progress follows the selected instances.

One fixed step advances world time, freezes active Job work, completes ready Jobs by stable ID, runs step-start Item schedules. New work earns no retroactive time and is excluded from its birth step’s frozen completion cohort, including zero-duration Jobs. Runtime/State retain no pending Production requests or queue capacity. Ready output blocks retain paid Jobs; timer blocks consume their pulse. Atmosphere progress and navigation history follow. Elapsed replay groups complete steps under one validation and publication.

Tick keeps one local Job lookup for that step. Completion can reuse it when Output preserves the exact provisional Job objects in order after detachment, optionally appending new work. Tick deletes the completed ID and indexes only the appended suffix. Other Jobs array changes rebuild the lookup from the current candidate before the next frozen ID. This transient result enters neither Runtime, State nor events.

Runtime owns required `time`, expressed in canonical four-decimal game minutes and projected unchanged to State. Save hydration and fresh initialization from `config.start.time` normalize input precision before gameplay reads. Tick imports `game-time` behavior to advance it once before lifecycle operations in each successful fixed step, including idle worlds. Ordinary Time Outcomes then assign through [`setRuntimeGameTimeFn`](../game-time/fn/setRuntimeGameTimeFn.ts) within the unpublished caller draft; the cheat command reuses that operation behind its own admission. There is no final clock overwrite or assignment marker. Operation Conditions retain their pinned snapshot, and subsequent operations see successful assignments. `game-time` imports the immutable simulation quantum, owns the scalar and its progression from explicit time inputs. Renderer lighting and authored Conditions read that canonical clock through their existing owners, without another clock mirror.

[`game-onboarding`](../game-onboarding/README.md) owns the player tutorial and authored letter before installed-resource acquisition. That entry scope holds static package presentation and independent save-less practice sessions; it does not create the selected game's Runtime or defer an installed session's start. Enter admits ordinary acquisition. [`createGameFx`](../installed-game/fx/createGameFx.ts) initializes a fresh world during bootstrap or hydrates an existing save without starting it again.

Installed Game starts prepared and paused until its Board is ready with a closed menu, including after load, restore or reset. It keeps durable save admission closed through complete bootstrap and readiness; failed or interrupted bootstrap writes no save. Ordinary Board playback owns activation and resume. Automatic pacing discards elapsed pause or stall time completely; only explicit manual advance executes multiple requested steps.

Installed package and save persistence use the host-selected [`GameDirectoryStorage`](../game-catalog/service/GameDirectoryStorage.ts) and [`GameSaveStorage`](../game-persistence/service/GameSaveStorage.ts) Context capabilities. [`createInstalledGameFactoryFx`](../installed-game/fx/createInstalledGameFactoryFx.ts) retains those exact capabilities, live preferences, host lifecycle and diagnostics Clock, returning a fresh Worker Game for every creation. The Worker captures State and its committed sequence together; the host encodes and writes that snapshot and returns its durable receipt. Catalog, reset and failed-save recovery use the same selected stores. The factory owns creation policy; [`createGameEngineResourceServiceFx`](../installed-game/fx/createGameEngineResourceServiceFx.ts) still owns serialized acquisition, leases and terminal finalization. Storage selection changes neither save codecs nor the canonical Runtime and does not add package identity to Studio Board.

Ordinary session shutdown order is:

```text
retire host producers and stop Tick
→ stop new command admission and cancel uncommitted commands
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
- Production validation, cleanup, immediate starts and atomic Board consumption.
- Runtime event, persistence, diagnostic and presentation consumers.
- Focused tests under `test/game-runtime`, `test/game-session`, `test/game-tick`, `test/game-persistence`, and the exact changed command owner.

Usually not affected:

- Portable Studio project persistence and Version object storage.
- Authored source parsing, compiler diagnostics or playable-directory admission/provenance.
- Three.js geometry and motion tuning unless the committed Runtime/Event projection changes.

If a Runtime schema changes, the last two groups can become affected through State, game-directory or renderer contracts. Follow the changed field rather than trusting this default.

Game and Studio inject the fixed `GameplaySpeedUpMultiplier` from `game-cheat` into `createGameSessionFx`, then `GameSessionLayerFx` and `TickLayerFx`. `TickLayerFx` reads live cheat permission and the saved Speed up option and converts the injected multiplier into a local monotonic cadence. Every due automatic wake, at normal or accelerated speed, advances at most one ordinary 100 ms step. The next cadence starts at that actual wake; all overdue time, including its fractional remainder, is discarded. No automatic path replays a real-time gap or accumulates simulation debt. `GameLoopLayerFx` uses Tick's next-delay result, compensates computation time, and waits on a positive timer between wakes so incoming worker messages can run. Overload slows playback. `advanceRuntimeElapsedFx` separately accepts explicit simulation-time budgets and retains its complete atomic fixed-step replay, including Studio's manual advance. Jobs, Intervals and lifetimes keep their ordinary simulation-step logic; toggling speed-up never settles work. Generic sessions default to normal speed when no multiplier is supplied. No cached idle-runtime proof skips an admitted step. Tick reads no desktop clock or UI clock over the bridge. Manual pause and resume both reset its local cadence, and no observation cursor is persisted. The installed Game shell uses [`useGameMenuPlayback`](../game-menu/ui/useGameMenuPlayback.ts) to open Game Menu on native pause and stop automatic Tick through every menu phase until closure completes. The playable route also pauses its exact session on committed leave; other pages keep it paused until Board returns with a closed menu. GameLoop rejects superseded pause/resume requests across pending Tick or cadence rebasing. Studio has no such menu or route binding and retains its original playback mode.

Runtime item IDs, revisions, and job IDs use the injectable [`RuntimeIdentityFx`](../runtime-identity/context/RuntimeIdentityFx.ts) entropy source, backed by host UUIDs. Identity entropy stays separate from seeded gameplay Random so retries cannot reuse identities merely by replaying the same roll seed. Tokens remain opaque; saved identities are not rewritten.

The optional [`RuntimeStoreObservationFx`](context/RuntimeStoreObservationFx.ts) observes attempts under that same write lock after admission. It may delegate identity entropy for recording, but capture runs synchronously after canonical assignment/publication. The asynchronous comparison cannot revoke a result or Cause. The [Rust Worker shadow](../game-worker-shadow/README.md) owns this comparison; disabled stores retain the original update/assignment path. Session construction explicitly captures this optional capability for its managed runtime.

`createGameSessionFx` captures the host's exact Effect Clock, Scheduler, Tick Clock, Runtime Identity and optional Runtime Store Observation and Simulation Advance observers at construction and provides them through the child runtime's bootstrap and retained Context. Both managed fiber entry points also select that Scheduler explicitly, including the first delegate that builds the cold Layer. Hydration, later commands, Tick, autosave and shutdown therefore retain the host's execution capabilities. Synchronous reads deliberately use Effect's synchronous scheduler while retaining the other host capabilities. The [Worker entry](../game-worker/worker/gameEngine.worker.ts) owns its MessageChannel scheduler until the server has drained; ordinary session callers retain their own scheduler. The session still owns its child runtime and Scope; other host services and registries are not inherited.

Apply/Receive owns the persisted per-item `interactionSequence` random-stream cursor. Successful interactions advance the binding owner's cursor atomically (source for Apply, target for Receive), including nested participant interactions; blocked retries and hydration retain it. It is history for the surviving identity, not input/production ownership, and does not restrict interaction reuse. Runtime and State item schemas carry it; `fromRuntimeFn` and `fromStateFx` preserve it while session revisions remain transient.

### Performance diagnostics

Internal gameplay operations use `Effect.fnUntraced`. Named `Effect.fn` spans remain at admitted command/query dispatch, canonical commit, Tick advance/step, and scoped session/runtime lifecycle boundaries. Typed domain failures and their exact UIDs remain intact; internal calls no longer add per-call spans or call/definition stack frames.

Desktop keeps rolling Game and Studio Board measurements in `engine-performance.jsonl` in the application's diagnostics directory. The [performance collector](../game-performance/fx/createEnginePerformanceFx.ts) observes each committed automatic or manual simulation advance after the Runtime lock releases. TS measures wall time from requesting the Runtime update through its return. Native Rust measures `Engine::apply_recorded` in the utility process, including operation decoding and replay bookkeeping. Its timer excludes decoding the identity tape, serializing the reply, port transfer and TS comparison. These boundaries measure different host overheads. `ts` covers all observed advances and `paired` compares only exact transitions with verified shadow parity, even when the two timings arrive in different windows.

Each versioned record includes the application version, platform, session, window duration, advance and fixed-step counts, total and peak durations, and advances above 100 ms. Peaks include the input world's Item, Job and initialized Space counts, including Inventories, and counts of committed moves, swaps and Job events. Counts inspect up to 2,048 events from each peak. `committedEvents` and `eventsCounted` expose any truncation. A manual advance may include many fixed steps, so peak duration is per advance. The diagnostic port sends only these numeric summaries and session metadata.

The [Electron diagnostics owner](../../electron/main/diagnostics/registerEnginePerformanceIpcFx.ts) pulls approximately every 10 seconds and keeps the current file plus two 1 MiB archives. A file-specific lock serializes rotation across parallel previews sharing the data directory. Polling and asynchronous writes are independent of gameplay and saves. Empty windows are skipped and a session can close before its next poll. The file stays local, separate from support export.

The existing `tick-performance` incident capture has a different scope. It aggregates automatic Tick cadence over at least one second and keeps recent samples for explicit or terminal session diagnostics:

- `windowMs`, `wakes`, `advances`, `failedAdvances`: elapsed observation window, loop wakes, actual replay calls, and rejected advances.
- `advanceMs`, `maxAdvanceMs`: summed and peak Tick work in the window, measured with the local monotonic Effect Clock. This includes runtime acquisition/replay/commit, excludes the observer callback, and does not measure GPU rendering.
- `maxWakeGapMs`: largest local monotonic gap between wakes, including prior work and host scheduling delay. Suspension behavior belongs to the local clock, and a large gap admits only one step. Large gaps with small advance cost point toward host scheduling rather than simulation cost.
- `simulationBudgetMs / windowMs`: achieved simulation-time budget per wall time; `speedMultiplier` is the selected effective multiplier at the last wake. A window spanning a toggle may contain both modes.
- `droppedWallMs`: time beyond the one admitted cadence interval at each due wake, at either normal or accelerated speed. An explicit pause/resume rebase discards its interval before observation and does not add it to this counter.
- `items`, `jobs`: counts at the last wake's input snapshot, without copying that snapshot into the log.

For a slow Board, compare normal and accelerated windows for the same session and item population. High `maxAdvanceMs` points to Tick/runtime work; high wake gaps alone are not proof of a renderer/GPU bottleneck. Production animation frame timing is not included in these counters.

### Forced owner removal

[`forceRemoveRuntimeItemFx`](fx/forceRemoveRuntimeItemFx.ts) plans permanent identity retirement on an explicit Runtime. It discards owned Jobs without refund, retires the Board root and recursively destroys its Inventory instances. The enclosing transaction commits state and facts together.

Hard Replace uses the same identity cleanup, then admits its fresh successor at the exact captured cell through ordinary Board geometry and vacancy policy. No buffer/tool returns or extra placement slot exist. [`applyOutcomeTableFx`](../outcome/fx/applyOutcomeTableFx.ts) keeps only a plan-local receipt of source Counters immediately before a successful Replace and the exact successor ID. Explicit single-Counter Transfer leaves use that receipt without rebinding ordinary Self, carrying value and bounds together. The receipt never crosses branches or nested plans and never enters State. Failure abandons both identities, transfers and all cleanup facts.







The explicit Remove Outcome uses the same identity and recursive Inventory cleanup. There are no held materials to return and no return-capacity failure. Interval scheduling never chooses removal implicitly; only authored Outcomes remove or replace. Removal, outputs and facts stay in the enclosing unpublished transaction.


### Installed save slots

Save and complete-world diagnostics share [`readRuntimeStateFieldsFn`](../game-persistence/fn/readRuntimeStateFieldsFn.ts) for nonpopulation fields. Each projects Items once under its own contract: saves omit revisions and holds, while diagnostics retain them without first constructing discarded save Items.

The existing Runtime Save mutex serializes autosave, manual snapshots and final flush. Installed-game storage keeps `current.serasave`, `manual.serasave`, `5-min.serasave`, `30-min.serasave`, and `4-hour.serasave` in the exact package directory. Desktop replaces a slot by renaming a temporary file; cloud writes the same opaque bytes directly to its account-scoped S3 object. Native modification time or S3 Last-Modified owns checkpoint age. Cloud first settles Current, then reads one fresh package inventory and batches writes to the exact due checkpoint paths; clearing batches all five removals. Manual saves and restore bypass checkpoint discovery. Its document-owned filesystem reuses one-hour operation grants while every inventory remains fresh; file sizes may change between writes. A failed native replacement leaves that slot's previous bytes and time intact. A save pass is not an aggregate transaction across slots: already-published slots may advance if a later checkpoint fails, and remaining due slots are retryable.

Autosave coalesces Runtime changes into bounded time windows, so continuous Tick progress cannot postpone saving indefinitely. Each save reads the latest committed Runtime under the same mutex; event-only transitions never request a save.

Explicit restore first pins and validates the selected bytes, then joins installed resource finalization with discard-only session shutdown, and replaces Current without checkpoint rotation. Reset removes the complete package save directory. No save slots are added to Studio Board persistence.

### Space definitions, instances and initialization

[`SpaceSchema`](../space/schema/SpaceSchema.ts) owns a named Space definition, with dimensions, a disabled-cell mask, initial Items and required Atmosphere. It has no ownership mode. [`readSpaceInstanceIdFn`](../space/fn/readSpaceInstanceIdFn.ts) derives one exact collision-free key for a global definition or an exact owning Item plus creating Space UID. Runtime/save `spaceUidByInstance` is the canonical initialized-instance inventory, mapping each key to its active definition. Item `inventories` owns creating-UID-to-instance bindings; there is no second ownership registry. Empty initialized instances remain valid.

[`resolveSpaceInstanceFx`](../space/fx/resolveSpaceInstanceFx.ts) resolves and initializes a global or Item-owned instance in the caller's unpublished draft. Repeated access reuses state. A dead owner cannot create an Inventory. [`planStartFx`](../game-start/fx/planStartFx.ts) initializes the explicit ordered `initialSpaceUids`, preserving unseen-room simulation from startup. It does not instantiate the complete catalogue. Every existing instance, global or Inventory, participates in Tick regardless of presentation. Hydration restores exact state and never repeats initialization. [`fromStateFx`](../game-persistence/fx/fromStateFx.ts) requires the configured home’s exact initialized global instance for Inventory evacuation, even if a reset changed its active definition.

[`resetSpaceRuntimeFx`](../space/fx/resetSpaceRuntimeFx.ts) explicitly rebuilds one exact instance from a selected definition, preserving its key and Inventory binding while changing its active definition. It destroys the instance’s Items, owned Inventories, Jobs, selected Lines and schedules without refunds or terminal outputs. Other surviving instances retain exact state. Reset clears that instance’s Atmosphere override; authored Atmosphere selection continues to use the existing bounded per-instance transition owner.

[`readBoardGeometryFn`](fn/readBoardGeometryFn.ts) projects geometry only from an initialized instance's active definition; [`readBoardGeometryFx`](fx/readBoardGeometryFx.ts) rejects unavailable geometry through typed domain admission. [`isSpaceCellFn`](../space/fn/isSpaceCellFn.ts) is the shared bounds-and-mask predicate. There is no project-dimension or undefined-Space fallback. Geometry stays in loaded Config, never State; commit and hydration validation reject Board cells outside the current usable shape without relocating or deleting identities.

### Item-owned Inventories

Preserving an Item ID preserves all its Inventory bindings through Board movement and save/load. On one owner, outcomes and receiver transport selecting the same creating Space UID share a room; different owners or UIDs select independent rooms. A global operation using that definition selects its separate shared global instance.

[`destroyInventoriesFx`](../space/fx/destroyInventoriesFx.ts) integrates with permanent identity removal, material consumption and Space reset. It recursively destroys exact owned rooms, their Board contents and work, and nested owned rooms without refunds or lifecycle settlement. Captured work in destroyed instances stops. Destruction removes metadata and invalid history, returning a deleted current room to the exact existing `start.currentSpaceUid` global instance with its active definition and contents preserved. The transient evacuation receipt annotates only the final published view; later authored navigation still wins. No receipt enters Runtime or State.

Stable instance keys never recycle between owners. Callers check canonical initialized membership directly. Commit and hydration validation require valid active/creating definitions and exact live Inventory owner/key bindings, and validate every current/previous/Board instance reference. No numeric ranges, allocation pool or recycled-address policy exists. Shape changes affect persistence, authoring/reference validation, Graph recipes, MCP and generated project schemas; ordinary local placement, simulation policy and unrelated global switches retain their owners.

Production start only pays inputs and creates work; Tick owns completion for zero and nonzero durations. Self and Query Order call ordinary start directly with complete live inputs and an idle owner. [OutcomeRuntimeFx](../outcome/context/OutcomeRuntimeFx.ts) binds Move → Apply/Receive → non-Move Outcome settlement without a static dispatcher cycle. Each Production or Interval table owns its direct Move allowance; contact branches contain no Move. Order needs no recursive start capability.

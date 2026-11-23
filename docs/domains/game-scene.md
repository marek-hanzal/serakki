# Game Scene

Game Scene owns the visible Three.js Board. The Worker publishes value-only Board views and bounded cosmetic hints through [`GameWorkerClient`](../../@game/src/game-worker/type/GameWorkerClient.ts); scene code renders those values and never reads Runtime or decides gameplay ([architecture.md](../engineering/architecture.md)). Player-facing presentation rules belong to [presentation.md](../game/presentation.md); authored Background, fog, Board AO and lighting values belong to [authoring.md](../game/authoring.md#background-fog-and-board-ao).

## Seam owners

Scene internals live under `game-scene`, `tile-rendering`, `tile-presentation`, `tile-interaction` and `lighting`; these owners are the seams other code depends on:

| Seam | Owner |
| --- | --- |
| Acquisition, ordered teardown, Board subscription, activation and capture | [createMainRuntimeFx](../../@game/src/game-scene/fx/createMainRuntimeFx.ts), [MainRuntime](../../@game/src/game-scene/service/MainRuntime.ts) |
| Semantic Board projection (C++) | [Board view](../../@engine/src/board-view/fn/build.hpp) |
| Pinned publication time and Board environment | [readGameSceneFrameFn](../../@game/src/game-scene/fn/readGameSceneFrameFn.ts), [BoardLighting](../../@game/src/game-scene/service/BoardLighting.ts) |
| External directing and read-only lookup | [CameraEvent](../../@game/src/game-scene/constant/CameraEvent.ts), [LocateEvent](../../@game/src/game-scene/constant/LocateEvent.ts) |
| Space navigation/reset readiness | [createBoardTransitionPresenterFx](../../@game/src/game-scene/fx/createBoardTransitionPresenterFx.ts) |

## Changing this island

Likely affected: Game Shell mount/teardown, Game View/Worker publication values, Tile Presentation media hydration, Tile Rendering visuals and animation channels, Tile Interaction gestures, Studio previews that borrow the render owners ([createAtmospherePreviewFx](../../@studio/src/tile-rendering/fx/createAtmospherePreviewFx.ts)), and focused `test/game-scene` or `test/tile-*` behavior.

Not affected: Engine Tick, production outcomes, project persistence, Studio authoring and Electron IPC. DTO changes follow the [Game Worker](game-worker.md) contract; an Engine owner changes only if canonical command semantics change.

Upgrading Three.js WebGPU (pinned; public node-material and render-pipeline APIs only, no renderer patch or backend fallback; `three` moves together in `@game`, `@studio` and `@web`, `@types/three` in `@game` and `@studio`): exercise in real Electron a Board close/reopen, sibling canvases, cold map retirement, drag capture, native mask blending and output composition.

## Cross-owner invariants

- The scene renders projections only. Activity, progress, shortcut availability and Material selection come from the C++ [Board view](../../@engine/src/board-view/fn/build.hpp). Drop validity and assistance candidates come from the [interaction view](../../@engine/src/skb3-interaction-view/fn/write.hpp). Pointer pixels never run matching.
- No camera value, cursor size, hover state or presentation receipt enters Runtime, saves or Serapack configuration.
- Scene, tile-rendering and pointer owners capture their acquisition Effect Context for native callbacks and never import the desktop `RendererRuntime`. Desktop and website supply their own execution root.
- The scene-local services provided by `createMainRuntimeFx` (frame loop, animation driver, actor store, surface, presentation runtime) are per-scene, never process singletons or a second gameplay store.
- `TextureStore` and gameplay interaction admission are caller-owned across canvas remounts; the scene Scope never closes them.
- Late callbacks (texture generations, flights, compilation, capture encoding) cannot publish into a retired actor, scene or capture.
- Rendered time comes only from one applied publication via `readGameSceneFrameFn`, never from a newer control-status message.
- `BoardLighting` alone owns the presentation clock. It advances by committed simulation steps, never extrapolates past committed engine time, and Background, fog and Board AO consume its sampled environment rather than keeping their own.
- Physical light, shadow and fog are presentation. Gameplay rules never observe incident light.
- One actor exists per visible runtime identity. Retained departure actors and visual receipts follow current Board identities and bounded pending contacts, never accumulated history.
- Canonical placement, interaction order and availability never wait for choreography; animation requests can be replaced or cancelled without changing Engine truth.
- Missing or overflowed cosmetic hints never change essential actor state and are never replayed.
- Gameplay actor and definition IDs stay numeric wire values; renderer handles stay opaque text. Resource-only previews use Item UID `0`, which never enters gameplay admission.
- The scene's interaction carries only an interaction ID and final semantic target. The Worker owns the source, Item hold and revalidation ([Game Worker](game-worker.md#open-requests-and-commands)).
- DOM reads (cursor surfaces, `data-ui` markers) never decide Three.js gameplay admission.

## Flow

1. **Acquire.** `useBoardRuntime` registers its scoped lifetime with `GameInteractionControl` before canvas acquisition. `createMainRuntimeFx` observes the Board, holds an exact `loading` pause, initializes the native application, prepares artwork and one complete frame, then activates the prepared Worker session and releases its route and Board pause reasons. Installed-player Boards additionally fade in once; Studio and practice Boards do not.
2. **Publish.** Each applied publication passes through `readGameSceneFrameFn` → `BoardLighting.applyFrameFx` → `createBoardActorHydratorFx` (static media under the scene's config) → `createMainReconcilerFx` (actor identity) → `createPresentationRuntimeFx` (choreography requests from hints) → tile actors and the demand frame loop.
3. **Navigate or reset.** `createBoardTransitionPresenterFx` fades the live host out, holds one exact `loading` pause that joins the last in-flight view, prepares the latest committed Board completely (decode, GPU upload, shader compile, one complete frame) and only then fades in. A newer publication retires obsolete readiness. A current preparation failure stays dark and blocked. The Game Shell [`SpaceTransitionNotice`](../../@game/src/game-shell/ui/SpaceTransitionNotice.tsx) owns the player notice.
4. **Interact.** `createMainDragControllerFx` maps a pointer gesture to `interaction.start`, coalesced `interaction-target` updates and a final `interaction.execute` or `interaction.cancel`. Drop settles after the client applies the command's publication barrier. Interaction is blocked until the Board settles and while `GameMenuControl.isInteractionBlockedFn` reports a pending menu action.
5. **Retire.** Retirement closes drop admission, cancels the current interaction and then joins ordered cleanup in dependency order (actors and animator before their surface). An already accepted command still finishes against its original session. Parent retirement joins scene teardown before the provider unloads shared textures.

## Pause holders

The scene holds `loading` pauses under exact holder objects, separately for initial preparation and each room transition. Retirement can therefore never resume another scene's loading or override menu, route or system pauses. Pause-reason rules belong to [Game Worker](game-worker.md#time-and-lifecycle).

## DOM seams

These markers are the only coupling between the scene and surrounding React UI; there is no registry or shared camera state.

- `[data-ui="BoardSurface"]` selects which mounted Board's camera receives keyboard input; without one, only a sole mounted canvas qualifies. `BoardSurface` `edgePan={false}` disables edge navigation (the live Studio Board does).
- The `camera` and `locate` CustomEvents are dispatched on that exact canvas. Their schemas and JSDoc (including a dispatch example) are the contract; press capture's [camera keyframes](studio-command.md) and [practice framing](../../@game/src/game-onboarding/fx/frameTutorialBoardFx.ts) depend on exact `pose` framing.
- The cursor owner reads `data-ui-cursor`, `data-ui-cursor-scope="wait"` and `data-ui-portal-root` on DOM surfaces, and the canvas events [`BoardPanEvent`](../../@game/src/game-scene/constant/BoardPanEvent.ts), [`BoardEdgePanEvent`](../../@game/src/game-scene/constant/BoardEdgePanEvent.ts), [`ItemDragEvent`](../../@game/src/tile-interaction/constant/ItemDragEvent.ts) and [`ItemHoverEvent`](../../@game/src/tile-interaction/constant/ItemHoverEvent.ts). It never infers gesture state from mouse buttons and owns no gesture or command admission.

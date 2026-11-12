import { readBoardAtmosphereFn } from "~/game-scene/fn/readBoardAtmosphereFn";
import { readGameSceneFrameFn } from "~/game-scene/fn/readGameSceneFrameFn";
import { BoardCaptureFrameEvent } from "~/game-scene/constant/BoardCaptureFrameEvent";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { Context, Effect, Exit, Schedule, Scope } from "effect";
import { createBoardCaptureFx } from "~/game-scene/fx/createBoardCaptureFx";
import { match } from "ts-pattern";

import type { GameEngine } from "~/playable-game/type/GameEngine";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createAnimationDriverFx } from "~/tile-rendering/fx/createAnimationDriverFx";
import { createDropFeedbackFx } from "~/game-scene/fx/createDropFeedbackFx";
import { createActorAnimatorFx } from "~/tile-rendering/fx/createActorAnimatorFx";
import { readScenePaletteFx } from "~/tile-rendering/fx/readScenePaletteFx";
import { createCursorGrabMotionFx } from "~/tile-interaction/fx/createCursorGrabMotionFx";
import { createMainDragControllerFx } from "~/tile-interaction/fx/createMainDragControllerFx";
import { createDropPresentationFx } from "~/tile-interaction/fx/createDropPresentationFx";
import { ItemDropPendingEvent } from "~/tile-interaction/constant/ItemDropPendingEvent";
import { createDropSubmissionFx } from "~/tile-interaction/fx/createDropSubmissionFx";
import { createApplicationOwnerFx } from "~/tile-rendering/fx/createApplicationOwnerFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import { createMainReconcilerFx } from "~/game-scene/fx/createMainReconcilerFx";
import { createBoardCameraFx } from "~/game-scene/fx/createBoardCameraFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import { createMainSurfaceFx } from "~/game-scene/fx/createMainSurfaceFx";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";
import { createPresentationRuntimeFx } from "~/game-scene/fx/createPresentationRuntimeFx";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { createDragOriginGhostsFx } from "~/tile-interaction/fx/createDragOriginGhostsFx";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { MainSurface } from "~/game-scene/service/MainSurface";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";
import { prepareBoardFrameFx } from "~/game-scene/fx/prepareBoardFrameFx";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createBoardOcclusionFx } from "~/game-scene/fx/createBoardOcclusionFx";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createArtworkMaterialShaderFx } from "~/tile-rendering/fx/createArtworkMaterialShaderFx";
import { ArtworkMaterialShader } from "~/tile-rendering/service/ArtworkMaterialShader";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";

interface CreateMainRuntimeProps {
	readonly dragThreshold: number;
	readonly edgePan?: boolean;
	readonly fitPadding?: number;
	readonly game: GameEngine;
	readonly host: HTMLElement;
	readonly onActivateFn: (
		item: TileActorItem,
		intent: MainActivationIntent,
		origin: HTMLElement,
	) => void | PromiseLike<void>;
	readonly onRejectedDropFn?: () => void;
	readonly textures: TextureStore;
	readonly reveal?: boolean;
	readonly onCaptureDiagnosticFn?: (record: DiagnosticRecordSchema.Type) => void;
	readonly onMemoryDiagnosticFn?: (record: DiagnosticRecordSchema.Type) => void;
	readonly graphics: {
		readonly readFn: () => GraphicsSettingsSchema.Type;
		readonly subscribeFn: (onChangeFn: () => void) => () => void;
	};
}

/**
 * Composes the main scene's explicit owner graph without taking ownership of gameplay state.
 *
 * Every acquisition registers a reverse-order rollback immediately. Transition subscribers,
 * interactions, animations, actors, surfaces, and finally the Three.js application must close in that
 * dependency order on both partial initialization failure and normal teardown.
 */
export const createMainRuntimeFx = Effect.fn("createMainRuntimeFx")(function* ({
	dragThreshold,
	edgePan,
	fitPadding,
	game,
	host,
	onActivateFn,
	onRejectedDropFn,
	textures,
	reveal = false,
	onCaptureDiagnosticFn,
	onMemoryDiagnosticFn,
	graphics,
}: CreateMainRuntimeProps) {
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const runSyncExitFn = Effect.runSyncExitWith(context);
	const reportCriticalFailureFn = (cause: unknown) =>
		game.reportCriticalFailureFn("game-presentation", cause);
	const scope = yield* Scope.make();
	let closed = false;
	let closeCaptureFx: Effect.Effect<void> = Effect.void;
	let closeFramesFx: Effect.Effect<void> = Effect.void;
	const rollbackEffects: Effect.Effect<void>[] = [];
	const registerRollbackFn = (closeFx: Effect.Effect<void>) => {
		rollbackEffects.unshift(closeFx);
	};
	const rollbackFx = Effect.suspend(() =>
		// Each owner runs even after an earlier defect; Effect retains their exact combined Cause.
		rollbackEffects.reduce(
			(cleanupFx, ownerCloseFx) => cleanupFx.pipe(Effect.ensuring(ownerCloseFx)),
			Effect.void,
		),
	);
	yield* Scope.addFinalizer(scope, rollbackFx);
	// All callers join the same disposal. An interrupted closer cannot retire only half a scene.
	// Cache the settled Exit: native cached effects intentionally retry interrupted failures.
	const closeExitFx = yield* Effect.cached(
		Effect.suspend(() => {
			closed = true;
			// Retire capture requests and their frame source before native cleanup can yield.
			return runSyncExitFn(closeCaptureFx.pipe(Effect.ensuring(closeFramesFx)));
		}).pipe(
			Effect.ensuring(Scope.close(scope, Exit.void)),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	const closeFx = closeExitFx.pipe(
		Effect.flatMap((exit) => exit),
		Effect.uninterruptible,
	);
	const acquireOwnerFx = <
		Owner extends {
			readonly closeFx: Effect.Effect<void>;
		},
		Error,
		Requirements,
	>(
		acquireFx: Effect.Effect<Owner, Error, Requirements>,
	) =>
		Effect.uninterruptibleMask((restoreFx) =>
			restoreFx(acquireFx).pipe(
				Effect.tap((owner) => Effect.sync(() => registerRollbackFn(owner.closeFx))),
			),
		);
	return yield* Effect.gen(function* () {
		// The lease admits only a compact Board projection and retires with this scene Scope.
		yield* Effect.acquireRelease(Effect.sync(game.observeBoardFn), (releaseFn) =>
			Effect.sync(releaseFn),
		).pipe(Scope.provide(scope));
		const initialLoadingOwner = {};
		const setInitialLoadingFx = (loading: boolean) =>
			Effect.promise(() => game.setPauseReasonFn("loading", loading, initialLoadingOwner));
		registerRollbackFn(setInitialLoadingFx(false));
		yield* setInitialLoadingFx(true);
		let latestTransition = yield* Effect.suspend(() => {
			const available = readGameSceneFrameFn(game.getViewFn());
			if (available !== null) return Effect.succeed(available);
			let removeViewFn: () => void = () => undefined;
			let removeFatalFn: () => void = () => undefined;
			return Effect.callback<GameSceneFrame>((resumeFn) => {
				const readFn = () => {
					const fatal = game.getFatalErrorFn();
					if (fatal !== null) return resumeFn(Effect.die(fatal));
					const frame = readGameSceneFrameFn(game.getViewFn());
					if (frame !== null) resumeFn(Effect.succeed(frame));
				};
				removeViewFn = game.subscribeViewFn(readFn);
				removeFatalFn = game.subscribeFatalErrorFn(readFn);
				readFn();
			}).pipe(
				Effect.ensuring(
					Effect.sync(() => {
						removeViewFn();
						removeFatalFn();
					}),
				),
			);
		});
		let observedTransition = latestTransition;
		let atmosphereEnvironment = readBoardAtmosphereFn({
			config: game.config,
			environment: latestTransition.board.environment,
		});
		const application = yield* Effect.uninterruptibleMask((restoreFx) =>
			restoreFx(
				createApplicationOwnerFx({
					host,
					reportCriticalFailureFn,
					clipBoardGlow: true,
				}),
			).pipe(
				Effect.tap((application) =>
					Effect.sync(() => {
						registerRollbackFn(application.closeFx);
						closeFramesFx = application.frames.closeFx;
					}),
				),
			),
		);
		if (reveal) application.canvas.style.opacity = "0";
		yield* application.setRenderingSuspendedFx(true, initialLoadingOwner);
		const frameContext = Context.add(context, DemandFrameLoop, application.frames);
		// Materials borrow this table, so it outlives every actor and its native shader.
		const sourceIndex = yield* acquireOwnerFx(createLightSourceIndexFx());
		const artworkLights = yield* acquireOwnerFx(createArtworkLightSourcesFx());
		const artworkShader = yield* acquireOwnerFx(createArtworkMaterialShaderFx());
		const defaultSurfaceSettings: ArtworkSurfaceLighting = {
			enabled: true,
			height: 1.25,
			view: "lit",
		};
		const paletteState = {
			current: yield* readScenePaletteFx(host),
		};
		const actorStore = yield* acquireOwnerFx(createMainActorStoreFx());
		const actorContext = Context.add(frameContext, MainActorStore, actorStore);
		const animationDriver = yield* acquireOwnerFx(
			createAnimationDriverFx().pipe(Effect.provideContext(actorContext)),
		);
		const animationContext = Context.add(actorContext, AnimationDriver, animationDriver);

		const animator = yield* acquireOwnerFx(
			createActorAnimatorFx().pipe(Effect.provideContext(animationContext)),
		);
		const animatorContext = Context.add(animationContext, ActorAnimator, animator);
		const dropFeedback = yield* acquireOwnerFx(
			createDropFeedbackFx({
				label: "DropFeedbackLayer",
			}).pipe(Effect.provideContext(animatorContext)),
		);
		const surface = yield* Effect.uninterruptibleMask((restoreFx) =>
			restoreFx(
				createMainSurfaceFx({
					application,
					dropFeedback,
					game,
					initialBoard: latestTransition.board,
					palette: paletteState.current,
				}).pipe(Effect.provideContext(animatorContext)),
			).pipe(
				Effect.tap((surface) =>
					Effect.sync(() => {
						registerRollbackFn(surface.closeFx);
						// Actors die before their parent layers. Admit this ordering atomically with the surface.
						rollbackEffects.splice(rollbackEffects.indexOf(actorStore.closeFx), 1);
						rollbackEffects.splice(rollbackEffects.indexOf(animator.closeFx), 1);
						registerRollbackFn(actorStore.closeFx);
						registerRollbackFn(animator.closeFx);
					}),
				),
			),
		);
		let presentTransitionFn: ((transition: GameSceneFrame) => void) | undefined;
		const observeFrameFn = () => {
			if (closed) return;
			try {
				const frame = readGameSceneFrameFn(game.getViewFn());
				if (frame === null || frame.publicationId <= observedTransition.publicationId)
					return;
				observedTransition = frame;
				presentTransitionFn?.(frame);
			} catch (cause) {
				reportCriticalFailureFn(cause);
			}
		};
		yield* Effect.acquireRelease(
			Effect.sync(() => game.subscribeViewFn(observeFrameFn)),
			(removeFn) => Effect.sync(removeFn),
		).pipe(Scope.provide(scope));
		observeFrameFn();
		latestTransition = observedTransition;
		atmosphereEnvironment = readBoardAtmosphereFn({
			config: game.config,
			environment: latestTransition.board.environment,
		});
		let backgroundOwner: createAtmosphereBackgroundFx.Owner | undefined;
		const lightingOwner = yield* acquireOwnerFx(
			createBoardLightingFx({
				sourceIndex,
				captureBackgroundFx: (samples) =>
					backgroundOwner?.captureFx(samples) ?? Effect.succeed([]),
				readGraphicsSettingsFn: graphics.readFn,
				surfaceLighting: {
					sources: artworkLights,
					readSettingsFn: () => defaultSurfaceSettings,
				},
				time: latestTransition.worldTime,
				readEnvironmentFn: () => atmosphereEnvironment,
				application,
				surface,
			}).pipe(Effect.provideContext(animationContext)),
		);
		yield* acquireOwnerFx(
			createBoardOcclusionFx({
				application,
				readLayoutFn: surface.readLayoutFn,
				readGeometryFn: surface.readGeometryFn,
				readColorFn: () => lightingOwner.readFn().boardOcclusionColor,
				readEnabledFn: () => graphics.readFn().shadows,
			}),
		);

		const background = yield* acquireOwnerFx(
			createAtmosphereBackgroundFx({
				application,
				textures,
				readSamplesFn: lightingOwner.readBackgroundFn,
			}),
		);
		backgroundOwner = background;
		// Immutable config bounds the palette. Complete material readiness precedes reveal, capture and every retarget.
		yield* background.prepareFx(
			game.config.atmospheres.map(({ lighting }) => lighting),
			(materialUid) =>
				resolveArtworkMaterialFx({
					materialUid,
					config: game.config,
					getResourceUrlFn: game.getResourceUrlFn,
				}),
		);
		let advancedMaterials = graphics.readFn().advancedMaterials;
		const unsubscribeGraphicsFn = graphics.subscribeFn(() => {
			if (closed) return;
			const enabled = graphics.readFn().advancedMaterials;
			if (enabled !== advancedMaterials) {
				advancedMaterials = enabled;
				for (const actor of actorStore.actors.values())
					for (const visual of actor.visuals)
						runSyncFn(visual.setAdvancedMaterialsFx(enabled));
				for (const actor of actorStore.exitingActors)
					for (const visual of actor.visuals)
						runSyncFn(visual.setAdvancedMaterialsFx(enabled));
			}
			runSyncFn(lightingOwner.refreshFx);
		});
		registerRollbackFn(Effect.sync(unsubscribeGraphicsFn));
		const surfaceContext = Context.add(animatorContext, MainSurface, surface);
		const dragOriginGhosts = yield* acquireOwnerFx(
			createDragOriginGhostsFx({
				application,
				surface,
			}).pipe(Effect.provideContext(surfaceContext)),
		);
		const cursorGrab = yield* acquireOwnerFx(
			createCursorGrabMotionFx({
				application,
			}).pipe(Effect.provideContext(surfaceContext)),
		);
		const dropPresentation = yield* acquireOwnerFx(
			createDropPresentationFx({
				onPendingChangeFn: (pending) =>
					application.canvas.dispatchEvent(
						new CustomEvent(ItemDropPendingEvent, {
							bubbles: true,
							detail: pending,
						}),
					),
			}),
		);
		let settleDroppedActorFn: (actor: TileActor, swap?: boolean) => void = () => undefined;
		const dropSubmission = yield* acquireOwnerFx(
			createDropSubmissionFx({
				cursorGrab,
				dropPresentation,
				game,
				onSettledDropFn: (actor, swap) => settleDroppedActorFn(actor, swap),
				onRejectedDropFn,
				surface,
			}).pipe(Effect.provideContext(surfaceContext)),
		);
		// Scope finalizers close drop admission before ordered visual rollback.
		yield* Scope.addFinalizer(scope, dropSubmission.closeFx);
		const presentation = yield* acquireOwnerFx(
			createPresentationRuntimeFx().pipe(Effect.provideContext(surfaceContext)),
		);
		const presentationContext = Context.add(surfaceContext, PresentationRuntime, presentation);
		const drag = yield* acquireOwnerFx(
			createMainDragControllerFx({
				application,
				cursorGrab,
				dragThreshold,
				dragOriginGhosts,
				dropSubmission,
				game,
				isTravelingFx: presentation.isTravelingFx,
				onActivateFn,
				surface,
			}).pipe(Effect.provideContext(presentationContext)),
		);
		const initialGeometry = surface.readGeometryFn();
		const layout = readMainLayoutFn({
			boardHeight: initialGeometry.height,
			boardWidth: initialGeometry.width,
		});
		const camera = yield* acquireOwnerFx(
			createBoardCameraFx({
				application,
				drag,
				dragThreshold,
				edgePan,
				fitPadding,
				surfaces: [
					layout,
				],
			}).pipe(Effect.provideContext(presentationContext)),
		);
		const reconcileContext = Context.add(
			presentationContext,
			ArtworkMaterialShader,
			artworkShader,
		);
		const runReconcileFn = Effect.runSyncWith(reconcileContext);
		const reconciler = yield* acquireOwnerFx(
			createMainReconcilerFx({
				application,
				drag,
				dropPresentation,
				game,
				readAdvancedMaterialsFn: () => advancedMaterials,
				readPaletteFn: () => paletteState.current,
				textures,
			}).pipe(Effect.provideContext(reconcileContext)),
		);

		settleDroppedActorFn = (actor, swap) =>
			runReconcileFn(reconciler.settleDroppedActorFx(actor, swap));

		const applyTransitionFn = (
			transition: GameSceneFrame,
			mode: "hydrate" | "present" | "board-arrive",
		) => {
			if (closed) return;
			if (mode === "board-arrive") {
				runSyncFn(dragOriginGhosts.clearFx);
				runSyncFn(dropFeedback.clearFx);
				runSyncFn(presentation.cancelAllFx);
			}
			const previousGeometry = surface.readGeometryFn();
			atmosphereEnvironment = readBoardAtmosphereFn({
				config: game.config,
				environment: transition.board.environment,
			});
			latestTransition = transition;
			// Hit testing, actors and lighting observe the same applied Worker publication.
			runSyncFn(surface.setBoardFx(transition.board));
			const nextGeometry = surface.readGeometryFn();
			runSyncFn(lightingOwner.applyFrameFx(transition));
			const boundsChanged =
				previousGeometry.width !== nextGeometry.width ||
				previousGeometry.height !== nextGeometry.height;
			if (mode !== "present" || boundsChanged || previousGeometry.mask !== nextGeometry.mask)
				runSyncFn(surface.redrawFx);
			if (mode === "board-arrive" || boundsChanged) {
				const nextLayout = readMainLayoutFn({
					boardHeight: nextGeometry.height,
					boardWidth: nextGeometry.width,
				});
				runSyncFn(
					camera.setSurfacesFx(
						[
							nextLayout,
						],
						{
							animate: mode !== "board-arrive",
						},
					),
				);
			}
			runReconcileFn(
				match(mode)
					.with("hydrate", () => reconciler.hydrateFx(transition))
					.with("board-arrive", () => reconciler.boardArriveFx(transition))
					.with("present", () => reconciler.reconcileFx(transition))
					.exhaustive(),
			);
		};
		applyTransitionFn(observedTransition, "hydrate");
		const prepareFrameFx = prepareBoardFrameFx({
			application,
			actorStore,
			readFrameFn: () => latestTransition,
			isClosedFn: () => closed,
		});
		const transitionLoadingOwner = {};
		const transitionPresenter = yield* acquireOwnerFx(
			createBoardTransitionPresenterFx({
				host,
				applyTransitionFn,
				initialTransition: latestTransition,
				initialReveal: reveal,
				// Hidden Board replacement reads the newest publication without replaying hidden hints.
				readLatestTransitionFn: () => observedTransition,
				prepareBoardFx: prepareFrameFx,
				setLoadingFx: (loading) =>
					Effect.gen(function* () {
						if (!closed)
							yield* application.setRenderingSuspendedFx(
								loading,
								transitionLoadingOwner,
							);
						yield* Effect.promise(() =>
							game.setPauseReasonFn("loading", loading, transitionLoadingOwner),
						);
					}),
				resumeFramesFx: application.setRenderingSuspendedFx(false, transitionLoadingOwner),
				reportCriticalFailureFn,
				setInteractionBlockedFn: (blocked) => {
					// Apply deferred resize/palette to the visible projection before admitting input again.
					if (!blocked) redrawFn();
					runSyncFn(camera.setInteractionBlockedFx(blocked));
				},
			}),
		);
		if (reveal) application.canvas.style.opacity = "1";

		const redrawFn = () => {
			if (closed || !runSyncFn(transitionPresenter.isSettledFx)) return;
			runSyncFn(surface.redrawFx);
			runReconcileFn(reconciler.hydrateFx(latestTransition));
		};

		presentTransitionFn = transitionPresenter.presentFn;
		if (observedTransition.publicationId > latestTransition.publicationId)
			presentTransitionFn(observedTransition);
		// Presenter starts its exact loading holder synchronously before this bootstrap handoff.
		yield* application.setRenderingSuspendedFx(false, initialLoadingOwner);
		yield* setInitialLoadingFx(false);
		const captureFrameFn = () => {
			if (!closed && runSyncFn(transitionPresenter.isSettledFx))
				runSyncFn(application.frames.flushFx);
		};
		application.canvas.addEventListener(BoardCaptureFrameEvent, captureFrameFn);
		registerRollbackFn(
			Effect.sync(() =>
				application.canvas.removeEventListener(BoardCaptureFrameEvent, captureFrameFn),
			),
		);
		yield* Effect.uninterruptibleMask((restoreFx) =>
			restoreFx(application.addResizeListenerFx(redrawFn)).pipe(
				Effect.tap((removeResizeListenerFn) =>
					Effect.sync(() => registerRollbackFn(Effect.sync(removeResizeListenerFn))),
				),
			),
		);
		const appearanceObserver = new MutationObserver(() => {
			if (closed) return;
			paletteState.current = runSyncFn(readScenePaletteFx(host));
			runSyncFn(lightingOwner.refreshFx);
			runSyncFn(surface.setPaletteFx(paletteState.current));
			if (!runSyncFn(transitionPresenter.isSettledFx)) return;
			runSyncFn(surface.redrawFx);
			runReconcileFn(reconciler.refreshVisualsFx);
		});
		appearanceObserver.observe(document.documentElement, {
			attributeFilter: [
				"data-accent",
			],
			attributes: true,
		});
		registerRollbackFn(Effect.sync(() => appearanceObserver.disconnect()));

		const capture = yield* createBoardCaptureFx({
			application,
			animator,
			actorStore,
			dropPresentation,
			presentation,
			transitionSettledFx: transitionPresenter.isSettledFx,
			// While playback is running, ordinary clock interpolation has no fixed endpoint to wait for.
			lightingSettledFx: Effect.suspend(() =>
				game.getStatusFn().playback.running
					? Effect.succeed(true)
					: lightingOwner.isClockSettledFx,
			),
			game,
			readAppliedFrameFn: () => latestTransition,
			onDiagnosticFn: onCaptureDiagnosticFn,
		}).pipe(
			Effect.tap((owner) =>
				Effect.sync(() => {
					closeCaptureFx = owner.closeFx;
				}),
			),
			Effect.uninterruptible,
		);

		// Rendering owns activation: a prepared session cannot advance while native acquisition is cold.
		yield* Effect.tryPromise(async (signal) => {
			const isRetiredFn = () => signal.aborted || closed || game.presentation.isRetiredFn();
			if (isRetiredFn()) return;
			if (game.getStatusFn().lifecycle === "prepared")
				await game.requestFn(
					{
						op: "session.activate",
						payload: {},
					},
					signal,
				);
			if (isRetiredFn()) return;
			await game.setPauseReasonFn("route", false);
			if (isRetiredFn()) return;
			await game.setPauseReasonFn("board", false);
		});

		if (onMemoryDiagnosticFn !== undefined) {
			yield* Effect.try(() => {
				const {
					textures: uploadedTextures,
					texturesSize,
					total,
					geometries,
					renderTargets,
				} = application.renderer.info.memory;
				onMemoryDiagnosticFn({
					category: [
						"game",
						"presentation",
					],
					event: "board-memory-sample",
					level: "info",
					sessionId: game.diagnosticSessionId,
					data: {
						textures: uploadedTextures,
						textureBytes: texturesSize,
						estimatedGpuBytes: total,
						geometries,
						renderTargets,
						actors: actorStore.actors.size,
						exitingActors: actorStore.exitingActors.size,
						canvasWidth: application.canvas.width,
						canvasHeight: application.canvas.height,
						...textures.readMemoryFn(),
					},
				});
			}).pipe(
				Effect.ignore,
				Effect.repeat(Schedule.spaced("60 seconds")),
				Effect.delay("5 seconds"),
				Effect.forkIn(scope),
			);
		}

		return {
			canvas: application.canvas,
			readViewportCenterLocationFx: Effect.gen(function* () {
				if (closed || !(yield* transitionPresenter.isSettledFx)) return null;
				const point = application.unprojectFn({
					x: application.screen.width / 2,
					y: application.screen.height / 2,
				});
				const layout = surface.readLayoutFn();
				// Clamping outside the rectangle preserves Manhattan ordering of all usable cells.
				return {
					space: latestTransition.board.space,
					position: {
						x: Math.max(
							0,
							Math.min(
								layout.columns - 1,
								Math.floor((point.x - layout.x) / layout.cellSize),
							),
						),
						y: Math.max(
							0,
							Math.min(
								layout.rows - 1,
								Math.floor((point.y - layout.y) / layout.cellSize),
							),
						),
					},
				};
			}),
			setCelestialMaterialArcTiltFx: lightingOwner.setCelestialMaterialArcTiltFx,
			capturePngFx: capture.capturePngFx,
			cancelInteractionFx: camera.cancelInteractionFx,
			setInteractionBlockedFx: transitionPresenter.setInteractionBlockedFx,
			closeFx,
		} satisfies MainRuntime;
	}).pipe(Effect.onError(() => closeFx));
});

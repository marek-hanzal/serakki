import { readBoardAtmosphereFn } from "~/game-scene/fn/readBoardAtmosphereFn";
import { readGameSceneFrameFn } from "~/game-scene/fn/readGameSceneFrameFn";
import { BoardCaptureFrameEvent } from "~/game-scene/constant/BoardCaptureFrameEvent";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { Cause, Context, Effect, Exit, Scope } from "effect";
import { copyRenderedCanvasPngFx } from "~/game-scene/fx/copyRenderedCanvasPngFx";
import { match } from "ts-pattern";

import type { GameEngine } from "~/playable-game/type/GameEngine";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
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
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createAtmosphereBackgroundFx } from "~/game-scene/fx/createAtmosphereBackgroundFx";
import { createBoardOcclusionFx } from "~/game-scene/fx/createBoardOcclusionFx";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";

interface CreateMainRuntimeProps {
	readonly dragThreshold: number;
	readonly edgePan?: boolean;
	readonly game: GameEngine;
	readonly host: HTMLElement;
	readonly onActivateFn: (
		item: TileActorItem,
		intent: MainActivationIntent,
		origin: HTMLElement,
	) => void | PromiseLike<void>;
	readonly onRejectedDropFn?: () => void;
	readonly textures: TextureStore;
	readonly showGridLines?: boolean;
	readonly reveal?: boolean;
	readonly onCaptureDiagnosticFn?: (record: DiagnosticRecordSchema.Type) => void;
	readonly readArtworkLightingFn?: () => ArtworkSurfaceLighting;
	readonly graphics?: {
		readonly readFn: () => GraphicsSettingsSchema.Type;
		readonly subscribeFn: (onChangeFn: () => void) => () => void;
	};
}

/**
 * Composes the main scene's explicit owner graph without taking ownership of gameplay state.
 *
 * Every acquisition registers a reverse-order rollback immediately. Transition subscribers,
 * interactions, animations, actors, surfaces, and finally the Pixi application must close in that
 * dependency order on both partial initialization failure and normal teardown.
 */
export const createMainRuntimeFx = Effect.fn("createMainRuntimeFx")(function* ({
	dragThreshold,
	edgePan,
	game,
	host,
	onActivateFn,
	onRejectedDropFn,
	textures,
	showGridLines,
	reveal,
	onCaptureDiagnosticFn,
	readArtworkLightingFn,
	graphics,
}: CreateMainRuntimeProps) {
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const runPromiseFn = Effect.runPromiseWith(context);
	const reportCriticalFailureFn = (cause: unknown) =>
		game.reportCriticalFailureFn("game-presentation", cause);
	const scope = yield* Scope.make();
	let closed = false;
	const pendingCaptures = new Set<() => void>();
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
		Effect.sync(() => {
			closed = true;
			for (const retireCaptureFn of pendingCaptures) retireCaptureFn();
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
		let latestTransition = yield* Effect.suspend(() => {
			const available = readGameSceneFrameFn(game.getViewFn());
			if (available !== null) return Effect.succeed(available);
			return Effect.callback<GameSceneFrame>((resumeFn) => {
				const readFn = () => {
					const fatal = game.getFatalErrorFn();
					if (fatal !== null) return resumeFn(Effect.die(fatal));
					const frame = readGameSceneFrameFn(game.getViewFn());
					if (frame !== null) resumeFn(Effect.succeed(frame));
				};
				const removeViewFn = game.subscribeViewFn(readFn);
				const removeFatalFn = game.subscribeFatalErrorFn(readFn);
				readFn();
				return Effect.sync(() => {
					removeViewFn();
					removeFatalFn();
				});
			});
		});
		let observedTransition = latestTransition;
		let atmosphereEnvironment = readBoardAtmosphereFn({
			config: game.config,
			environment: latestTransition.board.environment,
		});
		const application = yield* acquireOwnerFx(
			createApplicationOwnerFx({
				host,
				reportCriticalFailureFn,
			}),
		);
		if (reveal) application.app.canvas.style.opacity = "0";
		const frameContext = Context.add(context, DemandFrameLoop, application.frames);
		// Materials borrow this table, so it outlives every actor and its native shader.
		const artworkLights = yield* acquireOwnerFx(createArtworkLightSourcesFx());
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
					showGridLines,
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
				captureBackgroundFx: (samples) =>
					backgroundOwner?.captureFx(samples) ?? Effect.succeed([]),
				readGraphicsSettingsFn: graphics?.readFn,
				surfaceLighting: {
					sources: artworkLights,
					readSettingsFn: readArtworkLightingFn ?? (() => defaultSurfaceSettings),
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
				readEnabledFn: () => graphics?.readFn().shadows ?? true,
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
		if (graphics !== undefined) {
			const unsubscribeFn = graphics.subscribeFn(() => runSyncFn(lightingOwner.refreshFx));
			registerRollbackFn(Effect.sync(unsubscribeFn));
		}
		const surfaceContext = Context.add(animatorContext, MainSurface, surface);
		const dragOriginGhosts = yield* acquireOwnerFx(
			createDragOriginGhostsFx({
				application,
				surface,
			}).pipe(Effect.provideContext(surfaceContext)),
		);
		const cursorGrab = yield* acquireOwnerFx(
			createCursorGrabMotionFx().pipe(Effect.provideContext(surfaceContext)),
		);
		const dropPresentation = yield* acquireOwnerFx(
			createDropPresentationFx({
				onPendingChangeFn: (pending) =>
					application.app.canvas.dispatchEvent(
						new CustomEvent(ItemDropPendingEvent, {
							bubbles: true,
							detail: pending,
						}),
					),
			}),
		);
		let settleDroppedActorFn: (actor: PixiTileActor) => void = () => undefined;
		const dropSubmission = yield* acquireOwnerFx(
			createDropSubmissionFx({
				cursorGrab,
				dropPresentation,
				game,
				onSettledDropFn: (actor) => settleDroppedActorFn(actor),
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
				surfaces: [
					layout,
				],
			}).pipe(Effect.provideContext(presentationContext)),
		);
		const reconciler = yield* acquireOwnerFx(
			createMainReconcilerFx({
				application,
				drag,
				game,
				readPaletteFn: () => paletteState.current,
				textures,
			}).pipe(Effect.provideContext(presentationContext)),
		);

		settleDroppedActorFn = (actor) => runSyncFn(reconciler.settleDroppedActorFx(actor));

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
			const previousFrame = latestTransition;
			const sameAssignment =
				previousFrame.board.boardEpoch === transition.board.boardEpoch &&
				previousFrame.board.environment.assignmentRevision ===
					transition.board.environment.assignmentRevision;
			atmosphereEnvironment = readBoardAtmosphereFn({
				config: game.config,
				environment: transition.board.environment,
				blendSource: sameAssignment
					? atmosphereEnvironment.transition?.blend?.source
					: undefined,
			});
			latestTransition = transition;
			// Hit testing, actors and lighting observe the same applied Worker publication.
			runSyncFn(surface.setBoardFx(transition.board));
			const nextGeometry = surface.readGeometryFn();
			const acceptedSimulationMs =
				mode === "present" && transition.presentation === "continue"
					? Math.max(0, transition.simulationStep - previousFrame.simulationStep) * 100
					: 0;
			runSyncFn(lightingOwner.setTimeFx(transition.worldTime, acceptedSimulationMs));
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
			runSyncFn(
				match(mode)
					.with("hydrate", () => reconciler.hydrateFx(transition))
					.with("board-arrive", () => reconciler.boardArriveFx(transition))
					.with("present", () => reconciler.reconcileFx(transition))
					.exhaustive(),
			);
		};
		applyTransitionFn(observedTransition, "hydrate");
		const transitionPresenter = yield* acquireOwnerFx(
			createBoardTransitionPresenterFx({
				applyTransitionFn,
				initialTransition: latestTransition,
				// Native Board replacement reads the newest applied publication without replaying hidden hints.
				readLatestTransitionFn: () => observedTransition,
				renderBoardFn: async () => {
					// Cold artwork settles without a browser frame; native capture suppresses rAF.
					await Promise.all(
						Array.from(
							actorStore.actors.values(),
							(actor) =>
								new Promise<void>((resolveFn, rejectFn) => {
									runSyncFn(
										whenVisualReadyFx({
											visual: actor.currentVisual,
											onReadyFn: resolveFn,
											onCancelFn: () =>
												rejectFn(
													new Error("The Board artwork is unavailable."),
												),
										}),
									);
								}),
						),
					);
					if (!closed) runSyncFn(application.frames.flushFx);
				},
				reportCriticalFailureFn,
				setInteractionBlockedFn: (blocked) => {
					// Apply deferred resize/palette to the visible projection before admitting input again.
					if (!blocked) redrawFn();
					runSyncFn(camera.setInteractionBlockedFx(blocked));
				},
			}),
		);

		const redrawFn = () => {
			if (closed || !runSyncFn(transitionPresenter.isSettledFx)) return;
			runSyncFn(surface.redrawFx);
			runSyncFn(reconciler.hydrateFx(latestTransition));
		};

		presentTransitionFn = transitionPresenter.presentFn;
		if (observedTransition.publicationId > latestTransition.publicationId)
			presentTransitionFn(observedTransition);
		const captureFrameFn = () => {
			if (!closed) runSyncFn(application.frames.flushFx);
		};
		application.app.canvas.addEventListener(BoardCaptureFrameEvent, captureFrameFn);
		registerRollbackFn(
			Effect.sync(() =>
				application.app.canvas.removeEventListener(BoardCaptureFrameEvent, captureFrameFn),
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
			runSyncFn(reconciler.refreshVisualsFx);
		});
		appearanceObserver.observe(document.documentElement, {
			attributeFilter: [
				"data-accent",
			],
			attributes: true,
		});
		registerRollbackFn(Effect.sync(() => appearanceObserver.disconnect()));

		if (reveal) {
			let cancelFrameFn: () => void = () => undefined;
			let animation: Animation | undefined;
			registerRollbackFn(
				Effect.sync(() => {
					cancelFrameFn();
					animation?.cancel();
				}),
			);
			const revealAfterRenderFn = () => {
				if (closed) return;
				try {
					for (const actor of actorStore.actors.values()) {
						const visual = actor.pendingVisual ?? actor.currentVisual;
						if (visual.textureState === "failed" || visual.textureState === "destroyed")
							throw new Error("The Board artwork is unavailable.");
						if (actor.pendingVisual !== null || visual.textureState !== "ready") {
							cancelFrameFn = runSyncFn(
								application.frames.scheduleAfterRenderFx(revealAfterRenderFn),
							);
							return;
						}
					}
					// Route snapshots must finish before the first complete live frame fades in.
					runSyncFn(
						Effect.forkIn(
							waitForActiveViewTransitionFx().pipe(
								Effect.andThen(
									Effect.sync(() => {
										if (closed) return;
										application.app.canvas.style.opacity = "1";
										animation = application.app.canvas.animate(
											[
												{
													opacity: 0,
													filter: "brightness(0.45)",
												},
												{
													opacity: 1,
													filter: "brightness(1)",
												},
											],
											{
												duration: 700,
												easing: "cubic-bezier(0.22, 1, 0.36, 1)",
											},
										);
									}),
								),
								Effect.catchCause((cause) =>
									closed || Cause.hasInterruptsOnly(cause)
										? Effect.void
										: Effect.sync(() => reportCriticalFailureFn(cause)),
								),
							),
							scope,
						),
					);
				} catch (cause) {
					reportCriticalFailureFn(cause);
				}
			};
			cancelFrameFn = runSyncFn(
				application.frames.scheduleAfterRenderFx(revealAfterRenderFn),
			);
			yield* application.frames.invalidateFx;
		}

		// Observe the visible frame only; diagnostics never participate in capture settlement.
		const recordCaptureDiagnosticFx = Effect.sync(() => {
			if (onCaptureDiagnosticFn === undefined) return;
			onCaptureDiagnosticFn({
				category: [
					"game",
					"presentation",
				],
				event: "board-screenshot-frame",
				level: "info",
				sessionId: game.diagnosticSessionId,
				data: {
					sequence: latestTransition.throughSequence,
					space: latestTransition.board.space,
					expectedItemIds: latestTransition.board.actors.map((item) => item.id),
					actors: Array.from(actorStore.actors.values(), (actor) => ({
						itemId: actor.item.id,
						instanceId: actor.instanceId,
						parent: actor.container.parent?.label ?? null,
						alpha: actor.container.getGlobalAlpha(),
						scaleX: actor.container.worldTransform.a,
						scaleY: actor.container.worldTransform.d,
						includeInBuild: actor.container.includeInBuild,
						displayStatus: actor.container.globalDisplayStatus,
						visualAlpha: actor.currentVisual.primary.getGlobalAlpha(),
						visualX: actor.currentVisual.primary.worldTransform.tx,
						visualY: actor.currentVisual.primary.worldTransform.ty,
						visualScaleX: actor.currentVisual.primary.worldTransform.a,
						visualScaleY: actor.currentVisual.primary.worldTransform.d,
						textureState: actor.currentVisual.textureState,
						textureUid: actor.currentVisual.primary.texture.uid,
						sourceUid: actor.currentVisual.primary.texture.source.uid,
						textureDestroyed: actor.currentVisual.primary.texture.destroyed,
					})),
				},
			});
		}).pipe(Effect.catchCause(() => Effect.void));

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

		return {
			canvas: application.app.canvas,
			capturePngFx: Effect.callback<string, Error>((resumeFn) => {
				if (closed || document.hidden) {
					resumeFn(Effect.fail(new Error("The visible Board canvas is unavailable.")));
					return;
				}
				let settled = false;
				let cancelFrameFn: () => void = () => undefined;
				const retireFn = () => {
					if (settled) return false;
					settled = true;
					pendingCaptures.delete(unavailableFn);
					cancelFrameFn();
					return true;
				};
				const settleFn = (resultFx: Effect.Effect<string, Error>) => {
					if (retireFn()) resumeFn(resultFx);
				};
				const unavailableFn = () =>
					settleFn(Effect.fail(new Error("The visible Board canvas is unavailable.")));
				const failFn = (cause: unknown) =>
					settleFn(
						Effect.fail(
							new Error("The Board canvas could not be captured.", {
								cause,
							}),
						),
					);
				pendingCaptures.add(unavailableFn);
				const captureAfterRenderFn = () => {
					if (settled) return;
					if (closed || document.hidden) {
						unavailableFn();
						return;
					}
					try {
						const fatalError = game.getFatalErrorFn();
						if (fatalError !== null)
							throw new Error("The Board scene failed before capture.", {
								cause: fatalError,
							});
						let visualsReady = true;
						for (const actor of actorStore.actors.values()) {
							const visual = actor.pendingVisual ?? actor.currentVisual;
							if (
								visual.textureState === "failed" ||
								visual.textureState === "destroyed"
							)
								throw new Error("The Board artwork is unavailable.");
							if (actor.pendingVisual !== null || visual.textureState !== "ready")
								visualsReady = false;
						}
						// A fresh frame can still show a held interaction target or a loading replacement.
						// Recheck the exact owners until their finite feedback and textures settle.
						if (
							!visualsReady ||
							!runSyncFn(presentation.isSettledFx) ||
							!runSyncFn(transitionPresenter.isSettledFx)
						) {
							cancelFrameFn = runSyncFn(
								application.frames.scheduleAfterRenderFx(captureAfterRenderFn),
							);
							return;
						}
						const { width, height } = application.app.screen;
						runSyncFn(recordCaptureDiagnosticFx);
						void runPromiseFn(
							copyRenderedCanvasPngFx({
								canvas: application.app.canvas,
								width,
								height,
							}),
						).then((dataUrl) => settleFn(Effect.succeed(dataUrl)), failFn);
					} catch (cause) {
						failFn(cause);
					}
				};
				cancelFrameFn = runSyncFn(
					application.frames.scheduleAfterRenderFx(captureAfterRenderFn),
				);
				runSyncFn(application.frames.invalidateFx);
				return Effect.sync(() => {
					retireFn();
				});
			}),
			cancelInteractionFx: camera.cancelInteractionFx,
			refreshLightingFx: lightingOwner.refreshFx,
			setInteractionBlockedFx: transitionPresenter.setInteractionBlockedFx,
			closeFx,
		} satisfies MainRuntime;
	}).pipe(Effect.onError(() => closeFx));
});

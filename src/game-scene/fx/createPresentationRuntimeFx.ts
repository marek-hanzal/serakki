import { Context, Effect } from "effect";

import { MainSurface } from "~/game-scene/service/MainSurface";
import type {
	PresentationRuntime,
	PresentationTarget,
} from "~/game-scene/service/PresentationRuntime";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { type AnimationControl, AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { createRetargetablePoseSamplerFx } from "~/tile-rendering/fx/createRetargetablePoseSamplerFx";
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import { readTravelDurationMsFn } from "~/tile-rendering/fn/readTravelDurationMsFn";

interface ActiveActorRequest {
	readonly actors: readonly PixiTileActor[];
	readonly keys: readonly string[];
	readonly slots: readonly string[];
	onRetireFn?: (replacementSlots: readonly string[]) => void;
}

const enterDurationMs = 160;
const exitDurationMs = 130;
const crossfadeDurationMs = 500;
const boardDurationMs = 100;
const boardOffsetPx = 40;

/** One owner for replaceable gameplay feedback; rendering and engine truth stay elsewhere. */
export const createPresentationRuntimeFx = Effect.fn("createPresentationRuntimeFx")(() =>
	Effect.contextWith(
		(
			context: Context.Context<
				ActorAnimator | AnimationDriver | DemandFrameLoop | MainSurface
			>,
		) =>
			Effect.sync((): PresentationRuntime => {
				const animator = Context.get(context, ActorAnimator);
				const animationDriver = Context.get(context, AnimationDriver);
				const frames = Context.get(context, DemandFrameLoop);
				const surface = Context.get(context, MainSurface);
				const runSyncFn = Effect.runSyncWith(context);
				const activeBySlot = new Map<string, ActiveActorRequest>();
				let nextGeneration = 0;
				let boardGeneration = 0;
				let boardControl: AnimationControl | null = null;
				let closed = false;

				const slotFn = (actor: PixiTileActor, kind: "lifecycle" | "pose" | "artwork") =>
					`${actor.instanceId}:${kind}`;
				const ownsFn = (request: ActiveActorRequest) =>
					!closed && request.slots.every((slot) => activeBySlot.get(slot) === request);
				const releaseFn = (request: ActiveActorRequest) => {
					for (const slot of request.slots) {
						if (activeBySlot.get(slot) === request) activeBySlot.delete(slot);
					}
				};
				const restoreAppearanceFx = Effect.fn("PresentationRuntime.restoreAppearanceFx")(
					function* (actor: PixiTileActor, replacementSlots: readonly string[]) {
						// A replacing lifecycle starts from the current frame; other takeovers need a complete face.
						if (
							actor.container.destroyed ||
							replacementSlots.includes(slotFn(actor, "lifecycle"))
						)
							return;
						yield* animator.setFx({
							actor,
							channel: "lifecycle-opacity",
							alpha: 1,
						});
						yield* animator.setFx({
							actor,
							channel: "lifecycle-scale",
							scale: 1,
						});
						actor.container.eventMode = "static";
					},
				);
				const retireFx = Effect.fn("PresentationRuntime.retireFx")(function* (
					request: ActiveActorRequest,
					replacementSlots: readonly string[] = [],
				) {
					releaseFn(request);
					for (const key of request.keys) yield* animator.cancelFx(key);
					request.onRetireFn?.(replacementSlots);
				});
				const beginFx = Effect.fn("PresentationRuntime.beginFx")(function* (
					claims: readonly {
						actor: PixiTileActor;
						kind: "lifecycle" | "pose" | "artwork";
					}[],
					channels: number,
				) {
					if (closed || claims.some(({ actor }) => actor.container.destroyed))
						return null;
					const slots = claims.map(({ actor, kind }) => slotFn(actor, kind));
					for (const previous of new Set(slots.map((slot) => activeBySlot.get(slot)))) {
						if (previous !== undefined) yield* retireFx(previous, slots);
					}
					const generation = ++nextGeneration;
					const request: ActiveActorRequest = {
						actors: claims.map(({ actor }) => actor),
						keys: Array.from(
							{
								length: channels,
							},
							(_, index) => `presentation:${generation}:${index}`,
						),
						slots,
					};
					for (const slot of slots) activeBySlot.set(slot, request);
					return request;
				});
				const completeFn = (request: ActiveActorRequest, onCompleteFn?: () => void) => {
					if (!ownsFn(request)) return;
					releaseFn(request);
					onCompleteFn?.();
				};
				const startWhenReadyFx = Effect.fn("PresentationRuntime.startWhenReadyFx")(
					function* (
						request: ActiveActorRequest,
						actor: PixiTileActor,
						startFx: () => Effect.Effect<void>,
					) {
						const visual = actor.pendingVisual ?? actor.currentVisual;
						const continueFn = () => {
							if (!ownsFn(request) || actor.container.destroyed) return;
							if ((actor.pendingVisual ?? actor.currentVisual) !== visual) {
								runSyncFn(startWhenReadyFx(request, actor, startFx));
								return;
							}
							runSyncFn(startFx());
						};
						if (visual.textureState === "ready") {
							continueFn();
							return;
						}
						yield* whenVisualReadyFx({
							visual,
							onReadyFn: continueFn,
							onCancelFn: () => {
								if (!ownsFn(request) || actor.container.destroyed) return;
								if ((actor.pendingVisual ?? actor.currentVisual) !== visual) {
									runSyncFn(startWhenReadyFx(request, actor, startFx));
								} else runSyncFn(retireFx(request));
							},
						});
					},
				);
				const stopBoardFx = Effect.sync(() => {
					boardGeneration += 1;
					if (boardControl !== null) runSyncFn(boardControl.stopFx);
					boardControl = null;
				});
				const animateBoardFx = Effect.fn("PresentationRuntime.animateBoardFx")(function* ({
					entering,
					onCompleteFn,
				}: {
					readonly entering: boolean;
					readonly onCompleteFn: () => void;
				}) {
					if (closed || surface.boardPresentationLayer.destroyed) return;
					yield* stopBoardFx;
					const layer = surface.boardPresentationLayer;
					if (entering) {
						layer.alpha = 0;
						layer.y = -boardOffsetPx;
					}
					const fromAlpha = layer.alpha;
					const fromY = layer.y;
					const toAlpha = entering ? 1 : 0;
					const toY = entering ? 0 : boardOffsetPx;
					const generation = boardGeneration;
					boardControl = yield* animationDriver.startTweenFx({
						durationMs: boardDurationMs,
						from: 0,
						onCompleteFn: () => {
							if (closed || generation !== boardGeneration || layer.destroyed) return;
							boardControl = null;
							layer.alpha = toAlpha;
							layer.y = toY;
							onCompleteFn();
						},
						onUpdateFn: (progress) => {
							if (closed || generation !== boardGeneration || layer.destroyed) return;
							layer.alpha = fromAlpha + (toAlpha - fromAlpha) * progress;
							layer.y = fromY + (toY - fromY) * progress;
						},
						to: 1,
					});
					yield* frames.invalidateFx;
				});
				const runTravelFx = Effect.fn("PresentationRuntime.runTravelFx")(function* ({
					actor,
					onArriveFn,
					ownerKey,
					readTargetFn,
					request,
					target,
				}: {
					readonly actor: PixiTileActor;
					readonly onArriveFn: () => void;
					readonly ownerKey: string;
					readonly readTargetFn: () => PresentationTarget | null;
					readonly request: ActiveActorRequest;
					readonly target: PresentationTarget;
				}) {
					const readPoseFn = (): PresentationTarget & {
						readonly scale: number;
					} => {
						const latest = readTargetFn() ?? target;
						return {
							scale: latest.size / Math.max(1, actor.size),
							x: latest.x,
							y: latest.y,
							size: latest.size,
						};
					};
					const startTravelFx = Effect.fn("PresentationRuntime.startTravelFx")(
						function* () {
							if (!ownsFn(request) || actor.container.destroyed) return;
							const destination = readPoseFn();
							const from = {
								scale: actor.container.scale.x,
								x: actor.container.x,
								y: actor.container.y,
							};
							if (
								from.x === destination.x &&
								from.y === destination.y &&
								from.scale === destination.scale
							) {
								onArriveFn();
								return;
							}
							const sampleFn = yield* createRetargetablePoseSamplerFx({
								from,
								readTargetFn: readPoseFn,
							});
							yield* animator.animateFx({
								actor,
								channel: "pose",
								durationMs: Math.max(
									180,
									readTravelDurationMsFn({
										fromX: from.x,
										fromY: from.y,
										tileSize: destination.size,
										toX: destination.x,
										toY: destination.y,
									}),
								),
								onCompleteFn: () => {
									if (!ownsFn(request)) return;
									const latest = readPoseFn();
									if (
										Math.hypot(
											actor.container.x - latest.x,
											actor.container.y - latest.y,
										) < 0.25 &&
										Math.abs(actor.container.scale.x - latest.scale) < 0.001
									) {
										runSyncFn(
											animator.setFx({
												actor,
												channel: "pose",
												scale: latest.scale,
												x: latest.x,
												y: latest.y,
											}),
										);
										onArriveFn();
										return;
									}
									runSyncFn(startTravelFx());
								},
								ownerKey,
								readPoseFn: sampleFn,
							});
						},
					);
					yield* startWhenReadyFx(request, actor, startTravelFx);
				});

				return {
					isSettledFx: Effect.sync(
						() => !closed && activeBySlot.size === 0 && boardControl === null,
					),
					arriveFromFx: Effect.fn("PresentationRuntime.arriveFromFx")(function* ({
						actor,
						onCompleteFn,
						origin,
						readTargetFn,
						target,
					}) {
						const request = yield* beginFx(
							[
								{
									actor,
									kind: "lifecycle",
								},
								{
									actor,
									kind: "pose",
								},
							],
							3,
						);
						if (request === null) return;
						request.onRetireFn = (replacementSlots) =>
							runSyncFn(restoreAppearanceFx(actor, replacementSlots));
						actor.container.eventMode = "none";
						yield* animator.setFx({
							actor,
							channel: "pose",
							scale: origin.size / Math.max(1, actor.size),
							x: origin.x,
							y: origin.y,
						});
						yield* animator.setFx({
							actor,
							channel: "lifecycle-opacity",
							alpha: 0,
						});
						yield* animator.setFx({
							actor,
							channel: "lifecycle-scale",
							scale: 0.8,
						});
						const landFn = () => {
							if (!ownsFn(request)) return;
							runSyncFn(
								animator.animateFx({
									actor,
									channel: "lifecycle-scale",
									durationMs: 65,
									onCompleteFn: () => {
										if (!ownsFn(request)) return;
										runSyncFn(
											animator.animateFx({
												actor,
												channel: "lifecycle-scale",
												durationMs: 90,
												onCompleteFn: () => {
													if (!ownsFn(request)) return;
													actor.container.eventMode = "static";
													completeFn(request, onCompleteFn);
												},
												ownerKey: request.keys[1],
												toScale: 1,
											}),
										);
									},
									ownerKey: request.keys[1],
									toScale: 1.06,
								}),
							);
						};
						yield* startWhenReadyFx(request, actor, () =>
							Effect.gen(function* () {
								let completed = 0;
								const finishArrivalFn = () => {
									if (++completed !== 3 || !ownsFn(request)) return;
									landFn();
								};
								yield* animator.animateFx({
									actor,
									channel: "lifecycle-opacity",
									durationMs: enterDurationMs,
									onCompleteFn: finishArrivalFn,
									ownerKey: request.keys[0],
									toAlpha: 1,
								});
								yield* animator.animateFx({
									actor,
									channel: "lifecycle-scale",
									durationMs: enterDurationMs,
									onCompleteFn: finishArrivalFn,
									ownerKey: request.keys[1],
									toScale: 1,
								});
								yield* runTravelFx({
									actor,
									onArriveFn: finishArrivalFn,
									ownerKey: request.keys[2],
									readTargetFn,
									request,
									target,
								});
							}),
						);
					}),
					appearFx: Effect.fn("PresentationRuntime.appearFx")(function* ({
						actor,
						delayMs,
						durationMs = enterDurationMs,
						onCompleteFn,
					}) {
						const request = yield* beginFx(
							[
								{
									actor,
									kind: "lifecycle",
								},
							],
							2,
						);
						if (request === null) return;
						request.onRetireFn = (replacementSlots) =>
							runSyncFn(restoreAppearanceFx(actor, replacementSlots));
						actor.container.eventMode = "none";
						yield* animator.setFx({
							actor,
							channel: "lifecycle-opacity",
							alpha: 0,
						});
						yield* animator.setFx({
							actor,
							channel: "lifecycle-scale",
							scale: 0.8,
						});
						yield* startWhenReadyFx(request, actor, () =>
							Effect.gen(function* () {
								let completeChannels = 0;
								const finishFn = () => {
									if (++completeChannels !== 2 || !ownsFn(request)) return;
									actor.container.eventMode = "static";
									completeFn(request, onCompleteFn);
								};
								yield* animator.animateFx({
									actor,
									channel: "lifecycle-opacity",
									delayMs,
									durationMs,
									onCompleteFn: finishFn,
									ownerKey: request.keys[0],
									toAlpha: 1,
								});
								yield* animator.animateFx({
									actor,
									channel: "lifecycle-scale",
									delayMs,
									durationMs,
									onCompleteFn: finishFn,
									ownerKey: request.keys[1],
									toScale: 1,
								});
							}),
						);
					}),
					disappearFx: Effect.fn("PresentationRuntime.disappearFx")(function* ({
						actor,
						durationMs = exitDurationMs,
						onCompleteFn,
					}) {
						const request = yield* beginFx(
							[
								{
									actor,
									kind: "lifecycle",
								},
							],
							2,
						);
						if (request === null) return;
						actor.container.eventMode = "none";
						let completeChannels = 0;
						const finishFn = () => {
							if (++completeChannels === 2) completeFn(request, onCompleteFn);
						};
						yield* animator.animateFx({
							actor,
							channel: "lifecycle-opacity",
							durationMs,
							onCompleteFn: finishFn,
							ownerKey: request.keys[0],
							toAlpha: 0,
						});
						yield* animator.animateFx({
							actor,
							channel: "lifecycle-scale",
							durationMs,
							onCompleteFn: finishFn,
							ownerKey: request.keys[1],
							toScale: 0.8,
						});
					}),
					crossfadeFx: Effect.fn("PresentationRuntime.crossfadeFx")(function* ({
						incoming,
						outgoing,
						onCompleteFn,
					}) {
						const request = yield* beginFx(
							[
								{
									actor: incoming,
									kind: "lifecycle",
								},
								{
									actor: outgoing,
									kind: "lifecycle",
								},
							],
							2,
						);
						if (request === null) return;
						// An interrupted crossfade still has to retire its outgoing actor.
						request.onRetireFn = (replacementSlots) => {
							runSyncFn(restoreAppearanceFx(incoming, replacementSlots));
							onCompleteFn?.();
						};
						incoming.container.eventMode = "none";
						yield* animator.setFx({
							actor: incoming,
							channel: "lifecycle-opacity",
							alpha: 0,
						});
						yield* startWhenReadyFx(request, incoming, () =>
							Effect.gen(function* () {
								let completeChannels = 0;
								const finishFn = () => {
									if (++completeChannels !== 2 || !ownsFn(request)) return;
									incoming.container.eventMode = "static";
									completeFn(request, onCompleteFn);
								};
								yield* animator.animateFx({
									actor: incoming,
									channel: "lifecycle-opacity",
									durationMs: crossfadeDurationMs,
									onCompleteFn: finishFn,
									ownerKey: request.keys[0],
									toAlpha: 1,
								});
								yield* animator.animateFx({
									actor: outgoing,
									channel: "lifecycle-opacity",
									durationMs: crossfadeDurationMs,
									onCompleteFn: finishFn,
									ownerKey: request.keys[1],
									toAlpha: 0,
								});
							}),
						);
					}),
					crossfadeArtworkFx: Effect.fn("PresentationRuntime.crossfadeArtworkFx")(
						function* ({ actor, onCompleteFn }) {
							const request = yield* beginFx(
								[
									{
										actor,
										kind: "artwork",
									},
								],
								1,
							);
							if (request === null) {
								onCompleteFn();
								return;
							}
							// The successor inherits every visible face at its live opacity. Explicit cancellation settles it.
							request.onRetireFn = (replacementSlots) => {
								if (!replacementSlots.includes(slotFn(actor, "artwork")))
									onCompleteFn();
							};
							yield* animator.animateFx({
								actor,
								channel: "artwork-opacity",
								durationMs: crossfadeDurationMs,
								ownerKey: request.keys[0],
								onCompleteFn: () => completeFn(request, onCompleteFn),
							});
						},
					),
					travelFx: Effect.fn("PresentationRuntime.travelFx")(function* ({
						actor,
						onCompleteFn,
						readTargetFn,
						target,
					}) {
						const request = yield* beginFx(
							[
								{
									actor,
									kind: "pose",
								},
							],
							1,
						);
						if (request === null) return;
						yield* runTravelFx({
							actor,
							onArriveFn: () => completeFn(request, onCompleteFn),
							ownerKey: request.keys[0],
							readTargetFn,
							request,
							target,
						});
					}),
					exitBoardFx: (onCompleteFn) =>
						animateBoardFx({
							entering: false,
							onCompleteFn,
						}),
					enterBoardFx: (onCompleteFn) =>
						animateBoardFx({
							entering: true,
							onCompleteFn,
						}),
					cancelActorFx: Effect.fn("PresentationRuntime.cancelActorFx")(
						function* (actor) {
							for (const request of new Set(activeBySlot.values())) {
								if (request.actors.includes(actor)) yield* retireFx(request);
							}
						},
					),
					isTravelingFx: Effect.fn("PresentationRuntime.isTravelingFx")((actor) =>
						Effect.sync(() => activeBySlot.has(slotFn(actor, "pose"))),
					),
					freezeActorsFx: Effect.fn("PresentationRuntime.freezeActorsFx")(
						function* (actors) {
							if (closed) return;
							// Abandon callbacks before stopping channels: cancellation normally settles faces.
							activeBySlot.clear();
							for (const actor of actors) {
								actor.visualTransitionGeneration += 1;
								for (const visual of actor.visuals) {
									visual.textureGeneration += 1;
									visual.readyListeners.clear();
								}
								yield* animator.cancelActorFx(actor);
							}
						},
					),
					cancelAllFx: Effect.gen(function* () {
						for (const request of new Set(activeBySlot.values()))
							yield* retireFx(request);
						yield* stopBoardFx;
					}),
					closeFx: Effect.gen(function* () {
						if (closed) return;
						closed = true;
						for (const request of new Set(activeBySlot.values()))
							yield* retireFx(request);
						yield* stopBoardFx;
					}),
				};
			}),
	),
);

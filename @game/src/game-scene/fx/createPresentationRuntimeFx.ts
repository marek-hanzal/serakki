// long-file: 685 lines; one replaceable gameplay-feedback owner: arrive, appear, disappear, crossfade and travel claims share one slot map, generation counter and ActorAnimator retirement path.
import { Context, Effect, Random } from "effect";

import type { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { createRetargetablePoseSamplerFx } from "~/tile-rendering/fx/createRetargetablePoseSamplerFx";
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import { readTravelDurationMsFn } from "~/tile-rendering/fn/readTravelDurationMsFn";
import { isSameTileActorArtworkFn } from "~/tile-rendering/fn/isSameTileActorArtworkFn";

interface ActiveActorRequest {
	readonly actors: readonly TileActor[];
	readonly keys: readonly string[];
	readonly slots: readonly string[];
	detachReadyListenerFn?: () => boolean;
	onRetireFn?: (replacementSlots: readonly string[]) => void;
}

interface TravelArc {
	readonly heightFactor: number;
	readonly angle: number;
	readonly additiveHeight?: boolean;
	readonly minimumDurationMs?: number;
}

const enterDurationMs = 160;
const exitDurationMs = 130;
const consumptionDurationMs = 300;
const crossfadeDurationMs = 500;

/** One owner for replaceable gameplay feedback; rendering and engine truth stay elsewhere. */
export const createPresentationRuntimeFx = Effect.fn("createPresentationRuntimeFx")(() =>
	Effect.contextWith((context: Context.Context<ActorAnimator>) =>
		Effect.sync((): PresentationRuntime => {
			const animator = Context.get(context, ActorAnimator);
			const runSyncFn = Effect.runSyncWith(context);
			const activeBySlot = new Map<string, ActiveActorRequest>();
			let nextGeneration = 0;
			let closed = false;

			const slotFn = (actor: TileActor, kind: "lifecycle" | "pose" | "artwork") =>
				`${actor.instanceId}:${kind}`;
			const ownsFn = (request: ActiveActorRequest) =>
				!closed && request.slots.every((slot) => activeBySlot.get(slot) === request);
			const releaseFn = (request: ActiveActorRequest) => {
				for (const slot of request.slots) {
					if (activeBySlot.get(slot) === request) activeBySlot.delete(slot);
				}
				request.detachReadyListenerFn?.();
			};
			const restoreAppearanceFx = Effect.fn("PresentationRuntime.restoreAppearanceFx")(
				function* (actor: TileActor, replacementSlots: readonly string[]) {
					// A replacing lifecycle starts from the current frame; other takeovers need a complete face.
					if (actor.closed || replacementSlots.includes(slotFn(actor, "lifecycle")))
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
					actor.interactive = true;
				},
			);
			const retireFx = Effect.fn("PresentationRuntime.retireFx")(function* (
				request: ActiveActorRequest,
				replacementSlots: readonly string[] = [],
			) {
				releaseFn(request);
				for (const key of request.keys) yield* animator.cancelFx(key);
				for (const actor of request.actors) {
					const poseSlot = slotFn(actor, "pose");
					if (
						actor.closed ||
						actor.container.position.z === 0 ||
						!request.slots.includes(poseSlot) ||
						replacementSlots.includes(poseSlot)
					)
						continue;
					// A successor pose starts at the visible height; an unowned pose must be grounded.
					yield* animator.setFx({
						actor,
						channel: "pose",
						x: actor.container.position.x,
						y: actor.container.position.y,
					});
				}
				request.onRetireFn?.(replacementSlots);
			});
			const beginFx = Effect.fn("PresentationRuntime.beginFx")(function* (
				claims: readonly {
					actor: TileActor;
					kind: "lifecycle" | "pose" | "artwork";
				}[],
				channels: number,
			) {
				if (closed || claims.some(({ actor }) => actor.closed)) return null;
				const slots = claims.map(({ actor, kind }) => slotFn(actor, kind));
				for (const previous of new Set(slots.map((slot) => activeBySlot.get(slot)))) {
					if (previous !== undefined) yield* retireFx(previous, slots);
				}
				// Retirement can synchronously destroy a claimed actor or close this owner.
				// Never publish requests whose animator can no longer complete them.
				if (closed || claims.some(({ actor }) => actor.closed)) return null;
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
			const completeFn = (request: ActiveActorRequest, onCompleteFn: () => void) => {
				if (!ownsFn(request)) return;
				releaseFn(request);
				onCompleteFn();
			};
			const startWhenReadyFx = Effect.fn("PresentationRuntime.startWhenReadyFx")(function* (
				request: ActiveActorRequest,
				actor: TileActor,
				startFx: () => Effect.Effect<void>,
			) {
				if (!ownsFn(request) || actor.closed) return;
				const visual = actor.pendingVisual ?? actor.currentVisual;
				const continueFn = () => {
					if (!ownsFn(request) || actor.closed) return;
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
				let removeFn: (() => void) | undefined;
				const detachFn = () => {
					if (request.detachReadyListenerFn !== detachFn) return false;
					request.detachReadyListenerFn = undefined;
					removeFn?.();
					return true;
				};
				// Terminal readiness can reenter before the provider returns its remover.
				request.detachReadyListenerFn = detachFn;
				removeFn = yield* whenVisualReadyFx({
					visual,
					onReadyFn: () => {
						if (detachFn()) continueFn();
					},
					onCancelFn: () => {
						if (!detachFn() || !ownsFn(request) || actor.closed) return;
						if ((actor.pendingVisual ?? actor.currentVisual) !== visual) {
							runSyncFn(startWhenReadyFx(request, actor, startFx));
						} else runSyncFn(retireFx(request));
					},
				});
				if (request.detachReadyListenerFn !== detachFn) removeFn();
			});
			const runTravelFx = Effect.fn("PresentationRuntime.runTravelFx")(function* ({
				actor,
				arc,
				onArriveFn,
				ownerKey,
				readTargetFn,
				request,
				target,
			}: {
				readonly actor: TileActor;
				readonly arc: TravelArc;
				readonly onArriveFn: () => void;
				readonly ownerKey: string;
				readonly readTargetFn: () => PresentationRuntime.Target | null;
				readonly request: ActiveActorRequest;
				readonly target: PresentationRuntime.Target;
			}) {
				const readPoseFn = (): PresentationRuntime.Target & {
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
				const startTravelFx = Effect.fn("PresentationRuntime.startTravelFx")(function* () {
					if (!ownsFn(request) || actor.closed) return;
					const destination = readPoseFn();
					const from = {
						scale: actor.container.scale.x,
						x: actor.container.position.x,
						y: actor.container.position.y,
					};
					const fromZ = actor.container.position.z;
					if (
						from.x === destination.x &&
						from.y === destination.y &&
						from.scale === destination.scale &&
						fromZ === 0
					) {
						onArriveFn();
						return;
					}
					const sampleFn = yield* createRetargetablePoseSamplerFx({
						from,
						readTargetFn: readPoseFn,
					});
					const dx = destination.x - from.x;
					const dy = destination.y - from.y;
					const distance = Math.hypot(dx, dy);
					const tile = Math.max(1, destination.size);
					const peak = Math.min(2 * tile, 1.5 * distance) * arc.heightFactor;
					// Inherited height already contributes to the midpoint of a retargeted hop.
					const lift = arc.additiveHeight ? peak : Math.max(0, peak - fromZ / 2);
					const bend =
						(Math.tan(arc.angle) * Math.min(1, (2 * tile) / Math.max(1, distance))) / 4;
					const minimumDurationMs =
						arc.minimumDurationMs ?? (distance === 0 && fromZ > 0 ? 300 : 180);
					yield* animator.animateFx({
						actor,
						channel: "pose",
						durationMs: Math.max(
							minimumDurationMs,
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
									actor.container.position.x - latest.x,
									actor.container.position.y - latest.y,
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
						readPoseFn: (progress) => {
							const pose = sampleFn(progress);
							const envelope = 4 * progress * (1 - progress);
							const drift = bend * envelope;
							return {
								scale: pose.scale,
								x: pose.x - dy * drift,
								y: pose.y + dx * drift,
								z: fromZ * (1 - progress) + lift * envelope,
							};
						},
					});
				});
				yield* startWhenReadyFx(request, actor, startTravelFx);
			});

			return {
				isSettledFx: Effect.sync(() => !closed && activeBySlot.size === 0),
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
					actor.interactive = false;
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
												actor.interactive = true;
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
								arc: {
									heightFactor: yield* Random.nextBetween(0.88, 1.12),
									angle: yield* Random.nextBetween(-0.09, 0.09),
								},
								onArriveFn: finishArrivalFn,
								ownerKey: request.keys[2],
								readTargetFn,
								request,
								target,
							});
						}),
					);
				}),
				appearFx: Effect.fn("PresentationRuntime.appearFx")(function* ({ actor }) {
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
					actor.interactive = false;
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
								actor.interactive = true;
								releaseFn(request);
							};
							yield* animator.animateFx({
								actor,
								channel: "lifecycle-opacity",
								durationMs: enterDurationMs,
								onCompleteFn: finishFn,
								ownerKey: request.keys[0],
								toAlpha: 1,
							});
							yield* animator.animateFx({
								actor,
								channel: "lifecycle-scale",
								durationMs: enterDurationMs,
								onCompleteFn: finishFn,
								ownerKey: request.keys[1],
								toScale: 1,
							});
						}),
					);
				}),
				disappearFx: Effect.fn("PresentationRuntime.disappearFx")(function* ({
					actor,
					onCompleteFn,
					slideTo,
				}) {
					const channels = slideTo === undefined ? 2 : 3;
					const durationMs =
						slideTo === undefined ? exitDurationMs : consumptionDurationMs;
					const request = yield* beginFx(
						[
							{
								actor,
								kind: "lifecycle",
							},
							...(slideTo === undefined
								? []
								: [
										{
											actor,
											kind: "pose" as const,
										},
									]),
						],
						channels,
					);
					if (request === null) return;
					actor.interactive = false;
					let remainingChannels = channels;
					const finishFn = () => {
						if (--remainingChannels === 0) completeFn(request, onCompleteFn);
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
					if (slideTo === undefined) return;
					const { x, y } = actor.container.position;
					const scale = actor.container.scale.x;
					const dx = slideTo.x + actor.grabOffset.x * scale - x;
					const dy = slideTo.y + actor.grabOffset.y * scale - y;
					yield* animator.animateFx({
						actor,
						channel: "pose",
						durationMs,
						onCompleteFn: finishFn,
						ownerKey: request.keys[2],
						readPoseFn: (progress) => ({
							scale,
							x: x + dx * progress,
							y: y + dy * progress,
						}),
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
						onCompleteFn();
					};
					incoming.interactive = false;
					yield* animator.setFx({
						actor: incoming,
						channel: "lifecycle-opacity",
						alpha: 0,
					});
					yield* startWhenReadyFx(request, incoming, () =>
						Effect.gen(function* () {
							// Runtime identity can change without changing the picture (for example,
							// an autonomous intent). Blending identical faces still loses opacity.
							if (
								// biome-ignore lint/plugin/review-long-condition: Skipping a crossfade requires identical ready artwork, unit opacity and matching geometry; otherwise the normal blend retains both actors.
								incoming.visuals.size === 1 &&
								outgoing.visuals.size === 1 &&
								outgoing.opacity === 1 &&
								outgoing.currentVisual.opacity === 1 &&
								outgoing.currentVisual.textureState === "ready" &&
								incoming.size === outgoing.size &&
								incoming.currentVisual.item.artworkScale ===
									outgoing.currentVisual.item.artworkScale &&
								isSameTileActorArtworkFn(
									incoming.currentVisual.item,
									outgoing.currentVisual.item,
								)
							) {
								yield* animator.setFx({
									actor: incoming,
									channel: "lifecycle-opacity",
									alpha: 1,
								});
								incoming.interactive = true;
								completeFn(request, onCompleteFn);
								return;
							}
							let completeChannels = 0;
							const finishFn = () => {
								if (++completeChannels !== 2 || !ownsFn(request)) return;
								incoming.interactive = true;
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
				crossfadeArtworkFx: Effect.fn("PresentationRuntime.crossfadeArtworkFx")(function* ({
					actor,
					onCancelFn,
					onCompleteFn,
				}) {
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
						onCancelFn();
						return;
					}
					// A successor inherits the live blend. Explicit cancellation must not
					// continue a coalesced replacement in a new animation request.
					request.onRetireFn = (replacementSlots) => {
						if (!replacementSlots.includes(slotFn(actor, "artwork"))) onCancelFn();
					};
					yield* animator.animateFx({
						actor,
						channel: "artwork-opacity",
						durationMs: crossfadeDurationMs,
						ownerKey: request.keys[0],
						onCompleteFn: () => completeFn(request, onCompleteFn),
					});
				}),
				travelFx: Effect.fn("PresentationRuntime.travelFx")(function* ({
					actor,
					onCompleteFn,
					readTargetFn,
					swap = false,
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
						arc: {
							heightFactor: swap ? 0.35 : 0.25,
							angle: 0,
							additiveHeight: swap,
							minimumDurationMs: swap ? 340 : undefined,
						},
						onArriveFn: () => completeFn(request, onCompleteFn),
						ownerKey: request.keys[0],
						readTargetFn,
						request,
						target,
					});
				}),
				cancelActorFx: Effect.fn("PresentationRuntime.cancelActorFx")(function* (
					actor,
					preservePose = false,
				) {
					const replacement = preservePose
						? [
								slotFn(actor, "pose"),
							]
						: [];
					for (const request of new Set(activeBySlot.values())) {
						if (request.actors.includes(actor)) yield* retireFx(request, replacement);
					}
				}),
				isTravelingFx: Effect.fnUntraced(function* (actor: TileActor) {
					return yield* Effect.sync(() => activeBySlot.has(slotFn(actor, "pose")));
				}),
				cancelAllFx: Effect.gen(function* () {
					for (const request of new Set(activeBySlot.values())) yield* retireFx(request);
				}),
				closeFx: Effect.gen(function* () {
					if (closed) return;
					closed = true;
					for (const request of new Set(activeBySlot.values())) yield* retireFx(request);
				}),
			};
		}),
	),
);

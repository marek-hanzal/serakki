import { Context, Effect } from "effect";
import { match } from "ts-pattern";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

interface ActiveAnimation {
	readonly actor: TileActor;
	readonly channel: ActorAnimator.Channel;
	readonly onCancelFn?: () => void;
	readonly ownerKey: string;
	control: AnimationDriver.Control | null;
}

/**
 * The sole writer for animated tile channels.
 *
 * Physical ownership is keyed by actor instance and typed channel. Caller owner keys only allow a
 * lifecycle scope to cancel its own work; two different owner keys can never write one channel.
 */
export const createActorAnimatorFx = Effect.fn("createActorAnimatorFx")(() =>
	Effect.contextWith((context: Context.Context<AnimationDriver | DemandFrameLoop>) =>
		Effect.sync((): ActorAnimator => {
			const animationDriver = Context.get(context, AnimationDriver);
			const frames = Context.get(context, DemandFrameLoop);
			const runSyncFn = Effect.runSyncWith(context);
			const activeAnimations = new Set<ActiveAnimation>();
			const animationsByOwner = new Map<string, ActiveAnimation>();
			const channelsByActor = new WeakMap<
				TileActor,
				Map<ActorAnimator.Channel, ActiveAnimation>
			>();
			let closed = false;

			const readActorChannelsFn = (actor: TileActor) => {
				const existing = channelsByActor.get(actor);
				if (existing !== undefined) return existing;
				const created = new Map<ActorAnimator.Channel, ActiveAnimation>();
				channelsByActor.set(actor, created);
				return created;
			};

			const releaseFn = (animation: ActiveAnimation) => {
				activeAnimations.delete(animation);
				if (animationsByOwner.get(animation.ownerKey) === animation) {
					animationsByOwner.delete(animation.ownerKey);
				}
				const channels = channelsByActor.get(animation.actor);
				if (channels?.get(animation.channel) === animation) {
					channels.delete(animation.channel);
				}
			};

			const cancelFn = (animation: ActiveAnimation | undefined) => {
				if (animation === undefined) return;
				releaseFn(animation);
				if (animation.control !== null) runSyncFn(animation.control.stopFx);
				animation.onCancelFn?.();
			};

			const cancelChannelFn = (actor: TileActor, channel: ActorAnimator.Channel) => {
				cancelFn(channelsByActor.get(actor)?.get(channel));
			};

			const applyWriteFn = (write: ActorAnimator.Write) => {
				if (write.actor.closed) return;
				match(write)
					.with(
						{
							channel: "drop-target",
						},
						(write) => {
							write.actor.visualLayer.scale.setScalar(write.factor);
							write.actor.feedbackOpacity = Math.min(1, write.factor);
						},
					)
					.with(
						{
							channel: "swap-lift",
						},
						(write) => {
							write.actor.container.position.z = write.z;
						},
					)
					.with(
						{
							channel: "pose",
						},
						(write) => {
							write.actor.container.position.set(write.x, write.y, write.z ?? 0);
							if (write.scale !== undefined)
								write.actor.container.scale.setScalar(write.scale);
						},
					)
					.with(
						{
							channel: "lifecycle-opacity",
						},
						(write) => {
							write.actor.opacity = write.alpha;
						},
					)
					.with(
						{
							channel: "assistance-opacity",
						},
						(write) => {
							write.actor.assistanceOpacity = write.alpha;
						},
					)
					.with(
						{
							channel: "lifecycle-scale",
						},
						(write) => {
							write.actor.lifecycleLayer.scale.setScalar(write.scale);
						},
					)
					.with(
						{
							channel: "hover-scale",
						},
						(write) => {
							write.actor.hoverLayer.scale.setScalar(write.scale);
						},
					)
					.with(
						{
							channel: "grab-offset",
						},
						(write) => {
							write.actor.grabOffset.set(write.pivotX, write.pivotY);
						},
					)
					.exhaustive();
			};

			const animateFx = Effect.fn("ActorAnimator.animateFx")(
				(animation: ActorAnimator.Animation) =>
					// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Tween admission, pose capture, channel updates and settlement share one actor owner across synchronous cancellation.
					Effect.sync(() => {
						if (closed) return;
						const { actor, channel } = animation;
						if (actor.closed) return;
						// Gameplay travel inherits the visible lift and takes over its height.
						if (channel === "pose") cancelChannelFn(actor, "swap-lift");
						if (channel === "swap-lift" && channelsByActor.get(actor)?.has("pose"))
							return;
						const ownerKey =
							animation.ownerKey ?? `${actor.instanceId ?? actor.item.id}:${channel}`;
						cancelChannelFn(actor, channel);
						cancelFn(animationsByOwner.get(ownerKey));
						// Cancellation callbacks are allowed to retire the actor synchronously. Three.js
						// destroys its transform internals at that point, so even reading the old pose
						// would be a use-after-destroy.
						if (closed || actor.closed) return;

						const fromX = actor.container.position.x;
						const fromY = actor.container.position.y;
						const fromZ = actor.container.position.z;
						const fromScale = actor.container.scale.x;
						const fromAlpha = actor.opacity;
						const fromAssistanceAlpha = actor.assistanceOpacity;
						const fromLifecycleScale = actor.lifecycleLayer.scale.x;
						const fromHoverScale = actor.hoverLayer.scale.x;
						const fromDragOcclusion = actor.dragOcclusion;
						const artworkAlphas =
							animation.channel === "artwork-opacity"
								? [
										...actor.visuals,
									]
										.filter((visual) => visual !== actor.pendingVisual)
										.map((visual) => ({
											visual,
											from: visual.opacity,
											to: visual === actor.currentVisual ? 1 : 0,
										}))
								: [];
						const fromDropScale =
							channel === "drop-target" ? actor.visualLayer.scale.x : 1;
						const fromDropAlpha = channel === "drop-target" ? actor.feedbackOpacity : 1;
						const active: ActiveAnimation = {
							actor,
							channel,
							onCancelFn: animation.onCancelFn,
							ownerKey,
							control: null,
						};
						activeAnimations.add(active);
						animationsByOwner.set(ownerKey, active);
						readActorChannelsFn(actor).set(channel, active);

						try {
							active.control = runSyncFn(
								animationDriver.startTweenFx({
									curve: animation.curve,
									delayMs: animation.delayMs,
									durationMs: animation.durationMs,
									from: 0,
									onUpdateFn: (progress) => {
										if (closed || actor.closed) return;
										match(animation)
											.with(
												{
													channel: "artwork-opacity",
												},
												() => {
													for (const {
														visual,
														from,
														to,
													} of artworkAlphas) {
														if (!visual.closed)
															visual.opacity =
																from + (to - from) * progress;
													}
												},
											)
											.with(
												{
													channel: "drag-occlusion",
												},
												(animation) => {
													actor.dragOcclusion =
														fromDragOcclusion +
														(animation.toFactor - fromDragOcclusion) *
															progress;
												},
											)
											.with(
												{
													channel: "drop-target",
												},
												(animation) => {
													actor.visualLayer.scale.setScalar(
														fromDropScale +
															(animation.toFactor - fromDropScale) *
																progress,
													);
													actor.feedbackOpacity =
														fromDropAlpha +
														(Math.min(1, animation.toFactor) -
															fromDropAlpha) *
															progress;
												},
											)
											.with(
												{
													channel: "swap-lift",
												},
												(animation) => {
													actor.container.position.z =
														fromZ + (animation.toZ - fromZ) * progress;
												},
											)
											.with(
												{
													channel: "pose",
												},
												(animation) => {
													const pose = animation.readPoseFn?.(progress);
													actor.container.position.x =
														pose?.x ??
														fromX +
															((animation.toX ?? fromX) - fromX) *
																progress;
													actor.container.position.y =
														pose?.y ??
														fromY +
															((animation.toY ?? fromY) - fromY) *
																progress;
													actor.container.position.z =
														pose?.z ??
														fromZ * Math.max(0, 1 - progress);
													const scale =
														pose?.scale ??
														fromScale +
															((animation.toScale ?? fromScale) -
																fromScale) *
																progress;
													actor.container.scale.setScalar(scale);
												},
											)
											.with(
												{
													channel: "hover-scale",
												},
												(animation) => {
													actor.hoverLayer.scale.setScalar(
														fromHoverScale +
															(animation.toScale - fromHoverScale) *
																progress,
													);
												},
											)
											.with(
												{
													channel: "lifecycle-opacity",
												},
												(animation) => {
													actor.opacity =
														fromAlpha +
														(animation.toAlpha - fromAlpha) * progress;
												},
											)
											.with(
												{
													channel: "assistance-opacity",
												},
												(animation) => {
													actor.assistanceOpacity =
														fromAssistanceAlpha +
														(animation.toAlpha - fromAssistanceAlpha) *
															progress;
												},
											)
											.with(
												{
													channel: "lifecycle-scale",
												},
												(animation) => {
													actor.lifecycleLayer.scale.setScalar(
														fromLifecycleScale +
															(animation.toScale -
																fromLifecycleScale) *
																progress,
													);
												},
											)
											.exhaustive();
									},
									onCompleteFn: () => {
										if (
											channelsByActor.get(actor)?.get(channel) !== active ||
											animationsByOwner.get(ownerKey) !== active
										) {
											return;
										}
										releaseFn(active);
										animation.onCompleteFn?.();
									},
									repeat: animation.repeat,
									to: 1,
								}),
							);
						} catch (cause) {
							releaseFn(active);
							throw cause;
						}
					}),
			);

			return {
				animateFx,
				cancelActorFx: Effect.fn("ActorAnimator.cancelActorFx")((actor) =>
					Effect.sync(() => {
						for (const animation of [
							...(channelsByActor.get(actor)?.values() ?? []),
						]) {
							cancelFn(animation);
						}
					}),
				),
				cancelChannelFx: Effect.fn("ActorAnimator.cancelChannelFx")((actor, channel) =>
					Effect.sync(() => cancelChannelFn(actor, channel)),
				),
				cancelFx: Effect.fn("ActorAnimator.cancelFx")((ownerKey) =>
					Effect.sync(() => cancelFn(animationsByOwner.get(ownerKey))),
				),
				isChannelActiveFx: Effect.fnUntraced(function* (
					actor: TileActor,
					channel: ActorAnimator.Channel,
				) {
					return yield* Effect.sync(
						() => channelsByActor.get(actor)?.has(channel) === true,
					);
				}),
				setFx: Effect.fn("ActorAnimator.setFx")((write) =>
					Effect.gen(function* () {
						if (write.channel === "pose") cancelChannelFn(write.actor, "swap-lift");
						cancelChannelFn(write.actor, write.channel);
						applyWriteFn(write);
						yield* frames.invalidateFx;
					}),
				),
				closeFx: Effect.sync(() => {
					if (closed) return;
					closed = true;
					const failures: unknown[] = [];
					for (const animation of [
						...activeAnimations,
					]) {
						try {
							cancelFn(animation);
						} catch (cause) {
							failures.push(cause);
						}
					}
					activeAnimations.clear();
					animationsByOwner.clear();
					if (failures.length > 0) {
						throw new AggregateError(
							failures,
							"Three.js actor animation cleanup failed.",
						);
					}
				}),
			};
		}),
	),
);

import { Context, Effect } from "effect";
import { match } from "ts-pattern";

import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { updateActorShadowsFx } from "~/tile-rendering/fx/updateActorShadowsFx";

interface ActiveAnimation {
	readonly actor: PixiTileActor;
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
				PixiTileActor,
				Map<ActorAnimator.Channel, ActiveAnimation>
			>();
			let closed = false;

			const readActorChannelsFn = (actor: PixiTileActor) => {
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

			const cancelChannelFn = (actor: PixiTileActor, channel: ActorAnimator.Channel) => {
				cancelFn(channelsByActor.get(actor)?.get(channel));
			};

			const applyWriteFn = (write: ActorAnimator.Write) => {
				if (write.actor.container.destroyed) return;
				match(write)
					.with(
						{
							channel: "shadow-lift",
						},
						(write) => {
							runSyncFn(updateActorShadowsFx(write.actor, write.lift));
						},
					)
					.with(
						{
							channel: "drop-target",
						},
						(write) => {
							write.actor.visualLayer.scale.set(write.factor);
							write.actor.visualLayer.alpha = Math.min(1, write.factor);
						},
					)
					.with(
						{
							channel: "pose",
						},
						(write) => {
							write.actor.container.x = write.x;
							write.actor.container.y = write.y;
							if (write.scale !== undefined)
								write.actor.container.scale.set(write.scale);
						},
					)
					.with(
						{
							channel: "lifecycle-opacity",
						},
						(write) => {
							write.actor.container.alpha = write.alpha;
						},
					)
					.with(
						{
							channel: "assistance-opacity",
						},
						(write) => {
							write.actor.lifecycleLayer.alpha = write.alpha;
						},
					)
					.with(
						{
							channel: "lifecycle-scale",
						},
						(write) => {
							write.actor.lifecycleLayer.scale.set(write.scale);
						},
					)
					.with(
						{
							channel: "hover-scale",
						},
						(write) => {
							write.actor.hoverLayer.scale.set(write.scale);
						},
					)
					.with(
						{
							channel: "grab-offset",
						},
						(write) => {
							write.actor.container.pivot.set(write.pivotX, write.pivotY);
						},
					)
					.exhaustive();
			};

			const animateFx = Effect.fn("ActorAnimator.animateFx")(
				(animation: ActorAnimator.Animation) =>
					Effect.sync(() => {
						if (closed) return;
						const { actor, channel } = animation;
						if (actor.container.destroyed) return;
						const ownerKey =
							animation.ownerKey ?? `${actor.instanceId ?? actor.item.id}:${channel}`;
						cancelChannelFn(actor, channel);
						cancelFn(animationsByOwner.get(ownerKey));
						// Cancellation callbacks are allowed to retire the actor synchronously. Pixi
						// destroys its transform internals at that point, so even reading the old pose
						// would be a use-after-destroy.
						if (closed || actor.container.destroyed) return;

						const fromX = actor.container.x;
						const fromY = actor.container.y;
						const fromScale = actor.container.scale.x;
						const fromAlpha = actor.container.alpha;
						const fromAssistanceAlpha = actor.lifecycleLayer.alpha;
						const fromLifecycleScale = actor.lifecycleLayer.scale.x;
						const fromHoverScale = actor.hoverLayer.scale.x;
						const fromShadowLift = actor.shadowLift;
						const colorVisual =
							channel === "artwork-color" ? actor.currentVisual : null;
						const fromColorFraction =
							colorVisual?.unitsFadeUniforms.uniforms.uColorFraction ?? 1;
						const artworkAlphas =
							animation.channel === "artwork-opacity"
								? [
										...actor.visuals,
									]
										.filter((visual) => visual !== actor.pendingVisual)
										.map((visual) => ({
											visual,
											from: visual.container.alpha,
											to: visual === actor.currentVisual ? 1 : 0,
										}))
								: [];
						const fromDropScale =
							channel === "drop-target" ? actor.visualLayer.scale.x : 1;
						const fromDropAlpha =
							channel === "drop-target" ? actor.visualLayer.alpha : 1;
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
						if (colorVisual !== null) colorVisual.unitsFadeFilter.enabled = true;

						try {
							active.control = runSyncFn(
								animationDriver.startTweenFx({
									curve: animation.curve,
									delayMs: animation.delayMs,
									durationMs: animation.durationMs,
									from: 0,
									onUpdateFn: (progress) => {
										if (closed || actor.container.destroyed) return;
										match(animation)
											.with(
												{
													channel: "shadow-lift",
												},
												(animation) => {
													runSyncFn(
														updateActorShadowsFx(
															actor,
															fromShadowLift +
																(animation.toLift -
																	fromShadowLift) *
																	progress,
														),
													);
												},
											)
											.with(
												{
													channel: "artwork-color",
												},
												(animation) => {
													if (
														colorVisual === null ||
														colorVisual.container.destroyed
													)
														return;
													colorVisual.unitsFadeUniforms.uniforms.uColorFraction =
														fromColorFraction +
														(animation.toFraction - fromColorFraction) *
															progress;
												},
											)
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
														if (!visual.container.destroyed)
															visual.container.alpha =
																from + (to - from) * progress;
													}
												},
											)
											.with(
												{
													channel: "drop-target",
												},
												(animation) => {
													actor.visualLayer.scale.set(
														fromDropScale +
															(animation.toFactor - fromDropScale) *
																progress,
													);
													actor.visualLayer.alpha =
														fromDropAlpha +
														(Math.min(1, animation.toFactor) -
															fromDropAlpha) *
															progress;
												},
											)
											.with(
												{
													channel: "pose",
												},
												(animation) => {
													const pose = animation.readPoseFn?.(progress);
													actor.container.x =
														pose?.x ??
														fromX +
															((animation.toX ?? fromX) - fromX) *
																progress;
													actor.container.y =
														pose?.y ??
														fromY +
															((animation.toY ?? fromY) - fromY) *
																progress;
													const scale =
														pose?.scale ??
														fromScale +
															((animation.toScale ?? fromScale) -
																fromScale) *
																progress;
													actor.container.scale.set(scale);
												},
											)
											.with(
												{
													channel: "hover-scale",
												},
												(animation) => {
													actor.hoverLayer.scale.set(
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
													actor.container.alpha =
														fromAlpha +
														(animation.toAlpha - fromAlpha) * progress;
												},
											)
											.with(
												{
													channel: "assistance-opacity",
												},
												(animation) => {
													actor.lifecycleLayer.alpha =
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
													actor.lifecycleLayer.scale.set(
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
										if (
											animation.channel === "artwork-color" &&
											colorVisual !== null &&
											!colorVisual.container.destroyed
										) {
											colorVisual.unitsFadeUniforms.uniforms.uColorFraction =
												animation.toFraction;
											colorVisual.unitsFadeFilter.enabled =
												animation.toFraction < 1;
										}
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
					actor: PixiTileActor,
					channel: ActorAnimator.Channel,
				) {
					return yield* Effect.sync(
						() => channelsByActor.get(actor)?.has(channel) === true,
					);
				}),
				setFx: Effect.fn("ActorAnimator.setFx")((write) =>
					Effect.gen(function* () {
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
						throw new AggregateError(failures, "Pixi actor animation cleanup failed.");
					}
				}),
			};
		}),
	),
);

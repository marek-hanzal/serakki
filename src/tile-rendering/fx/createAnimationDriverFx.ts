import { Context, Effect } from "effect";
import {
	animate,
	type AnimationPlaybackControls,
	type MotionValue,
	motionValue,
	springValue,
} from "motion";
import { match } from "ts-pattern";

import type { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

export namespace createAnimationDriverFx {
	export interface Props {
		readonly cancelFrameFn?: (frameId: number) => void;
		readonly requestFrameFn?: (callbackFn: FrameRequestCallback) => number;
	}
}

/**
 * Owns Motion controls and springs without exposing Motion or React to Three.js domains.
 *
 * Motion is only the interpolation clock. Every update invalidates Three.js's demand renderer, and
 * closing the driver stops all deferred callbacks before its scene destroys display objects.
 */
export const createAnimationDriverFx = Effect.fn("createAnimationDriverFx")(
	({
		cancelFrameFn = cancelAnimationFrame,
		requestFrameFn = requestAnimationFrame,
	}: createAnimationDriverFx.Props = {}) =>
		Effect.contextWith((context: Context.Context<DemandFrameLoop>) =>
			Effect.sync((): AnimationDriver => {
				const frames = Context.get(context, DemandFrameLoop);
				const runSyncFn = Effect.runSyncWith(context);
				const activeClosers = new Set<() => void>();
				let closed = false;

				const invalidateFn = () => runSyncFn(frames.invalidateFx);
				const inactiveControl: AnimationDriver.Control = {
					stopFx: Effect.void,
				};
				const inactiveSpring: AnimationDriver.Spring = {
					closeFx: Effect.void,
					setTargetFx: () => Effect.void,
				};
				const disposeAllFn = (disposers: ReadonlyArray<() => void>, message: string) => {
					const failures: unknown[] = [];
					for (const disposeFn of disposers) {
						try {
							disposeFn();
						} catch (cause) {
							failures.push(cause);
						}
					}
					if (failures.length > 0) throw new AggregateError(failures, message);
				};

				return {
					createSpringFx: Effect.fn("AnimationDriver.createSpringFx")(
						({ initialValue, onUpdateFn, options }) =>
							Effect.sync((): AnimationDriver.Spring => {
								if (closed) return inactiveSpring;
								const target = motionValue(initialValue);
								let value: MotionValue<number>;
								try {
									value = springValue<number>(target, options);
								} catch (cause) {
									disposeAllFn(
										[
											() => target.destroy(),
										],
										"Three.js spring acquisition cleanup failed.",
									);
									throw cause;
								}
								let springClosed = false;
								let removeChangeListenerFn: () => void;
								try {
									removeChangeListenerFn = value.on("change", (latest) => {
										if (closed || springClosed) return;
										try {
											onUpdateFn(latest);
										} catch (cause) {
											frames.reportCriticalFailureFn(cause);
										} finally {
											invalidateFn();
										}
									});
								} catch (cause) {
									disposeAllFn(
										[
											() => value.destroy(),
											() => target.destroy(),
										],
										"Three.js spring subscription cleanup failed.",
									);
									throw cause;
								}
								const closeFn = () => {
									if (springClosed) return;
									springClosed = true;
									activeClosers.delete(closeFn);
									disposeAllFn(
										[
											removeChangeListenerFn,
											// springValue defers retargeting to Motion's post-render step.
											// Settling first makes an already queued callback a no-op after teardown.
											() => value.jump(target.get()),
											() => value.destroy(),
											() => target.destroy(),
										],
										"Three.js spring cleanup failed.",
									);
								};
								activeClosers.add(closeFn);
								return {
									closeFx: Effect.sync(closeFn),
									setTargetFx: Effect.fnUntraced(function* (nextValue) {
										if (closed || springClosed) return;
										target.set(nextValue);
									}),
								};
							}),
					),
					startTweenFx: Effect.fn("AnimationDriver.startTweenFx")(
						({
							curve = {
								kind: "ease-in-out",
							} satisfies AnimationDriver.Curve,
							delayMs = 0,
							durationMs,
							from,
							onCompleteFn,
							onUpdateFn,
							repeat,
							to,
						}) =>
							Effect.sync((): AnimationDriver.Control => {
								if (closed) return inactiveControl;
								let controls: AnimationPlaybackControls | null = null;
								let completionFrameId: number | null = null;
								const playback: {
									state: "active" | "completing" | "completed" | "stopped";
								} = {
									state: "active",
								};
								const stopFn = () => {
									if (
										playback.state === "completed" ||
										playback.state === "stopped"
									) {
										return;
									}
									playback.state = "stopped";
									activeClosers.delete(stopFn);
									if (completionFrameId !== null) {
										cancelFrameFn(completionFrameId);
										completionFrameId = null;
									} else {
										controls?.stop();
									}
								};
								activeClosers.add(stopFn);
								try {
									const timing = match(curve)
										.with(
											{
												kind: "spring",
											},
											(curve) => ({
												bounce: curve.bounce,
												type: "spring" as const,
												visualDuration: durationMs / 1000,
											}),
										)
										.with(
											{
												kind: "linear",
											},
											() => ({
												duration: durationMs / 1000,
												ease: "linear" as const,
												repeat,
												type: "keyframes" as const,
											}),
										)
										.with(
											{
												kind: "ease-in-out",
											},
											() => ({
												duration: durationMs / 1000,
												ease: "easeInOut" as const,
												repeat,
												type: "keyframes" as const,
											}),
										)
										.exhaustive();
									controls = animate(from, to, {
										delay: delayMs / 1000,
										...timing,
										onUpdate: (latest) => {
											if (closed || playback.state !== "active") return;
											try {
												onUpdateFn(latest);
											} catch (cause) {
												frames.reportCriticalFailureFn(cause);
											} finally {
												invalidateFn();
											}
										},
										onComplete: () => {
											if (closed || playback.state !== "active") return;
											playback.state = "completing";
											completionFrameId = requestFrameFn(() => {
												completionFrameId = null;
												if (closed || playback.state !== "completing")
													return;
												playback.state = "completed";
												activeClosers.delete(stopFn);
												try {
													onCompleteFn?.();
												} catch (cause) {
													frames.reportCriticalFailureFn(cause);
												}
											});
										},
									});
								} catch (cause) {
									playback.state = "stopped";
									activeClosers.delete(stopFn);
									throw cause;
								}
								if (playback.state === "stopped") controls.stop();
								return {
									stopFx: Effect.sync(stopFn),
								};
							}),
					),
					closeFx: Effect.sync(() => {
						if (closed) return;
						closed = true;
						try {
							disposeAllFn(
								[
									...activeClosers,
								],
								"Three.js animation cleanup failed.",
							);
						} finally {
							activeClosers.clear();
						}
					}),
				};
			}),
		),
);

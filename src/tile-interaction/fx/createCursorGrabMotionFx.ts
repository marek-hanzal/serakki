import type { CursorGrabMotion } from "~/tile-interaction/type/CursorGrabMotion";
import { Context, Effect } from "effect";

import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";

const cursorGrabSpring = {
	type: "spring",
	stiffness: 560,
	damping: 38,
	mass: 0.85,
	restDelta: 0.05,
	restSpeed: 0.05,
	velocity: 0,
} as const;

/** Uses Motion springs to settle a dragged tile's center beneath the pointer. */
export const createCursorGrabMotionFx = Effect.fn("createCursorGrabMotionFx")(() =>
	Effect.contextWith((context: Context.Context<AnimationDriver | ActorAnimator>) =>
		Effect.sync((): CursorGrabMotion => {
			const animationDriver = Context.get(context, AnimationDriver);
			const animator = Context.get(context, ActorAnimator);
			const runSyncFn = Effect.runSyncWith(context);
			let springs: ReadonlyArray<AnimationDriver.Spring> = [];
			let closed = false;

			const stopFn = () => {
				const failures: unknown[] = [];
				for (const spring of springs) {
					try {
						runSyncFn(spring.closeFx);
					} catch (cause) {
						failures.push(cause);
					}
				}
				springs = [];
				if (failures.length > 0) {
					throw new AggregateError(failures, "Pixi cursor spring cleanup failed.");
				}
			};

			const finishFn = (actor: PixiTileActor) => {
				let cleanupFailure: unknown = null;
				try {
					stopFn();
				} catch (cause) {
					cleanupFailure = cause;
				}
				runSyncFn(
					animator.setFx({
						actor,
						channel: "pose",
						scale: actor.container.scale.x,
						x: actor.container.x - actor.container.pivot.x * actor.container.scale.x,
						y: actor.container.y - actor.container.pivot.y * actor.container.scale.y,
					}),
				);
				runSyncFn(
					animator.setFx({
						actor,
						channel: "grab-offset",
						pivotX: 0,
						pivotY: 0,
					}),
				);
				runSyncFn(
					animator.animateFx({
						actor,
						channel: "drag-occlusion",
						curve: {
							kind: "spring",
							bounce: 0,
						},
						durationMs: 140,
						toFactor: 0,
					}),
				);
				if (cleanupFailure !== null) throw cleanupFailure;
			};

			return {
				finishFx: Effect.fn("CursorGrabMotion.finishFx")((actor) =>
					Effect.sync(() => finishFn(actor)),
				),
				startFx: Effect.fn("CursorGrabMotion.startFx")((actor, pointer) =>
					Effect.sync(() => {
						if (closed) return;
						stopFn();
						const localPointerX =
							(pointer.x - actor.container.x) /
							Math.max(Number.EPSILON, actor.container.scale.x);
						const localPointerY =
							(pointer.y - actor.container.y) /
							Math.max(Number.EPSILON, actor.container.scale.y);
						const targetPivotX = actor.size / 2 - localPointerX;
						const targetPivotY = actor.size / 2 - localPointerY;
						const x = runSyncFn(
							animationDriver.createSpringFx({
								initialValue: actor.container.pivot.x,
								onUpdateFn: (value) => {
									if (closed || actor.container.destroyed) return;
									runSyncFn(
										animator.setFx({
											actor,
											channel: "grab-offset",
											pivotX: value,
											pivotY: actor.container.pivot.y,
										}),
									);
								},
								options: cursorGrabSpring,
							}),
						);
						let y: AnimationDriver.Spring;
						try {
							y = runSyncFn(
								animationDriver.createSpringFx({
									initialValue: actor.container.pivot.y,
									onUpdateFn: (value) => {
										if (closed || actor.container.destroyed) return;
										runSyncFn(
											animator.setFx({
												actor,
												channel: "grab-offset",
												pivotX: actor.container.pivot.x,
												pivotY: value,
											}),
										);
									},
									options: cursorGrabSpring,
								}),
							);
						} catch (cause) {
							runSyncFn(x.closeFx);
							throw cause;
						}
						springs = [
							x,
							y,
						];
						runSyncFn(x.setTargetFx(targetPivotX));
						runSyncFn(y.setTargetFx(targetPivotY));
						runSyncFn(
							animator.animateFx({
								actor,
								channel: "drag-occlusion",
								curve: {
									kind: "spring",
									bounce: 0,
								},
								durationMs: 140,
								toFactor: 1,
							}),
						);
					}),
				),
				closeFx: Effect.sync(() => {
					closed = true;
					stopFn();
				}),
			};
		}),
	),
);

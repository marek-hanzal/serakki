import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";
import type { CursorGrabMotion } from "~/tile-interaction/type/CursorGrabMotion";
import { Context, Effect } from "effect";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

const cursorGrabSpring = {
	type: "spring",
	stiffness: 560,
	damping: 38,
	mass: 0.85,
	restDelta: 0.05,
	restSpeed: 0.05,
	velocity: 0,
} as const;

/** Settles the visible alpha center beneath the pointer through the camera's ground inverse. */
export const createCursorGrabMotionFx = Effect.fn("createCursorGrabMotionFx")(
	({ application }: { readonly application: Pick<SceneApplication, "unprojectFn" | "view"> }) =>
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
						throw new AggregateError(
							failures,
							"Three.js cursor spring cleanup failed.",
						);
					}
				};

				const finishFn = (actor: TileActor) => {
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
							x:
								actor.container.position.x -
								actor.grabOffset.x * actor.container.scale.x,
							y:
								actor.container.position.y -
								actor.grabOffset.y * actor.container.scale.y,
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
								(pointer.x - actor.container.position.x) /
								Math.max(Number.EPSILON, actor.container.scale.x);
							const localPointerY =
								(pointer.y - actor.container.position.y) /
								Math.max(Number.EPSILON, actor.container.scale.y);
							const visual = actor.currentVisual;
							const height =
								visual.artworkLayout?.visibleHeight ??
								visual.size * tileArtworkScale * visual.item.artworkScale;
							const origin = application.unprojectFn({
								x: 0,
								y: 0,
							});
							// Horizontal alpha centering already belongs to artworkLayout. Hover growth
							// settles to one during pickup, so target the final image height, not its transient scale.
							const center = application.unprojectFn({
								x: 0,
								y: (-height / 2) * application.view.scale,
							});
							const targetPivotX =
								actor.size * tileArtworkGroundAnchor +
								center.x -
								origin.x -
								localPointerX;
							const targetPivotY =
								actor.size * tileArtworkGroundAnchor +
								center.y -
								origin.y -
								localPointerY;
							const x = runSyncFn(
								animationDriver.createSpringFx({
									initialValue: actor.grabOffset.x,
									onUpdateFn: (value) => {
										if (closed || actor.closed) return;
										runSyncFn(
											animator.setFx({
												actor,
												channel: "grab-offset",
												pivotX: value,
												pivotY: actor.grabOffset.y,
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
										initialValue: actor.grabOffset.y,
										onUpdateFn: (value) => {
											if (closed || actor.closed) return;
											runSyncFn(
												animator.setFx({
													actor,
													channel: "grab-offset",
													pivotX: actor.grabOffset.x,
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

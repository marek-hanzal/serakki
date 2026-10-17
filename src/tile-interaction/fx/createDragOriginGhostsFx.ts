import { Effect } from "effect";
import { Container, Matrix, RenderTexture, Sprite } from "pixi.js";

import { type AnimationControl, AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { DragOriginGhosts } from "~/tile-interaction/type/DragOriginGhosts";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";

interface Props {
	readonly application: PixiApplicationOwner;
	readonly surface: MainInteractionSurface;
}

interface Ghost {
	readonly container: Container;
	readonly stopRefreshingFn: () => void;
	readonly texture: RenderTexture;
	entrance: AnimationControl | null;
	exit: AnimationControl | null;
}

const entranceDurationMs = 130;
const exitDurationMs = 150;
const restingAlpha = 0.24;

/**
 * Mirrors a dragged actor at its committed origin without creating another gameplay actor.
 *
 * Ghosts live in the origin actor layer, below its interactive children. Their retained texture is
 * refreshed before every requested scene render so current Clock, job, and artwork state
 * remains visible. They never enter actor stores, hit testing, or drop preview,
 * and disappear only when presentation has settled the real actor or retired it from the main scene.
 */
export const createDragOriginGhostsFx = Effect.fn("createDragOriginGhostsFx")(function* ({
	application,
	surface,
}: Props) {
	const animationDriver = yield* AnimationDriver;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const ghosts = new Map<PixiTileActor, Ghost>();
	let closed = false;

	const destroyGhostFx = Effect.fn("DragOriginGhosts.destroyGhostFx")(function* (ghost: Ghost) {
		yield* ghost.entrance?.stopFx ?? Effect.void;
		yield* ghost.exit?.stopFx ?? Effect.void;
		ghost.stopRefreshingFn();
		ghost.container.destroy({
			children: true,
		});
		ghost.texture.destroy(true);
	});

	const clearFx = Effect.gen(function* () {
		const active = Array.from(ghosts.values());
		ghosts.clear();
		yield* Effect.forEach(active, destroyGhostFx, {
			discard: true,
		});
	});

	return {
		clearFx,
		beginFx: Effect.fn("DragOriginGhosts.beginFx")((actor) =>
			Effect.gen(function* () {
				if (closed || actor.container.destroyed || actor.size <= 0) return;
				const pose = yield* surface.readActorPoseFx(actor.item);
				if (pose === null) return;
				const stale = ghosts.get(actor);
				if (stale !== undefined) {
					ghosts.delete(actor);
					yield* destroyGhostFx(stale);
				}

				const texture = RenderTexture.create({
					antialias: true,
					height: actor.size,
					resolution: application.app.renderer.resolution,
					width: actor.size,
				});
				const captureTransform = new Matrix();
				const stopRefreshingFn = yield* application.frames.addBeforeRenderListenerFx(() => {
					if (actor.container.destroyed || texture.destroyed) return;
					const wasRenderGroup = actor.container.isRenderGroup;
					try {
						application.app.renderer.render({
							clearColor: [
								0,
								0,
								0,
								0,
							],
							container: actor.container,
							target: texture,
							transform: captureTransform,
						});
						texture.source.updateMipmaps();
					} finally {
						// Pixi enables a render group on the capture root; retaining it makes scene-level effects use actor-local transforms.
						if (!wasRenderGroup) actor.container.disableRenderGroup();
					}
				});
				const sprite = new Sprite({
					anchor: 0.5,
					eventMode: "none",
					texture,
				});
				sprite.width = pose.size;
				sprite.height = pose.size;
				const container = new Container({
					alpha: 0,
					eventMode: "none",
					interactiveChildren: false,
					label: `DragOriginGhost:${actor.item.id}:${actor.instanceId}`,
					x: pose.x + pose.size / 2,
					y: pose.y + pose.size / 2,
				});
				container.scale.set(0.88);
				container.addChild(sprite);
				pose.layer.addChildAt(container, 0);
				const ghost: Ghost = {
					container,
					entrance: null,
					exit: null,
					stopRefreshingFn,
					texture,
				};
				ghosts.set(actor, ghost);
				ghost.entrance = yield* animationDriver.startTweenFx({
					durationMs: entranceDurationMs,
					from: 0,
					onUpdateFn: (progress) => {
						if (container.destroyed) return;
						container.alpha = restingAlpha * progress;
						container.scale.set(0.88 + 0.12 * progress);
					},
					to: 1,
				});
			}),
		),
		settleFx: Effect.fn("DragOriginGhosts.settleFx")((actor) =>
			Effect.gen(function* () {
				const ghost = ghosts.get(actor);
				if (ghost === undefined || ghost.exit !== null) return;
				yield* ghost.entrance?.stopFx ?? Effect.void;
				ghost.entrance = null;
				const startAlpha = ghost.container.alpha;
				const startScale = ghost.container.scale.x;
				ghost.exit = yield* animationDriver.startTweenFx({
					durationMs: exitDurationMs,
					from: 0,
					onCompleteFn: () => {
						if (ghosts.get(actor) !== ghost) return;
						ghosts.delete(actor);
						runSyncFn(destroyGhostFx(ghost));
					},
					onUpdateFn: (progress) => {
						if (ghost.container.destroyed) return;
						ghost.container.alpha = startAlpha * (1 - progress);
						ghost.container.scale.set(startScale + 0.06 * progress);
					},
					to: 1,
				});
			}),
		),
		closeFx: Effect.gen(function* () {
			if (closed) return;
			closed = true;
			yield* clearFx;
		}),
	} satisfies DragOriginGhosts;
});

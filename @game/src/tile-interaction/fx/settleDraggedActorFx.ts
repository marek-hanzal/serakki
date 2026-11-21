import { Effect } from "effect";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { createRetargetablePoseSamplerFx } from "~/tile-rendering/fx/createRetargetablePoseSamplerFx";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";

interface Props {
	readonly actor: TileActor;
	readonly animator: ActorAnimator;
	readonly onCompleteFn?: () => void;
	readonly surface: MainInteractionSurface;
}

const minimumDurationMs = 125;
const maximumDurationMs = 240;
const durationPerTileMs = 18;

/** Returns one released actor to its latest canonical pose and interaction state. */
export const settleDraggedActorFx = Effect.fn("settleDraggedActorFx")(function* ({
	actor,
	animator,
	onCompleteFn,
	surface,
}: Props) {
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	actor.dragging = false;
	const pose = yield* surface.readActorPoseFx(actor.item);
	if (pose === null || actor.closed) {
		onCompleteFn?.();
		return;
	}
	surface.transientActorLayer.add(actor.container);
	actor.container.renderOrder = 0;
	// Keeps a released tile responsive while preserving readable travel across a distant board.
	const distanceInTiles =
		Math.hypot(pose.x - actor.container.position.x, pose.y - actor.container.position.y) /
		Math.max(1, pose.size);
	const durationMs = Math.min(
		maximumDurationMs,
		Math.max(minimumDurationMs, minimumDurationMs + distanceInTiles * durationPerTileMs),
	);
	// Layout may retarget the settle in flight; every frame samples the live surface pose.
	const readTargetPoseFn = () => {
		const latest = runSyncFn(surface.readActorPoseFx(actor.item)) ?? pose;
		return {
			scale: latest.size / Math.max(1, actor.size),
			x: latest.x,
			y: latest.y,
		};
	};
	const readPoseFn = yield* createRetargetablePoseSamplerFx({
		from: {
			scale: actor.container.scale.x,
			x: actor.container.position.x,
			y: actor.container.position.y,
		},
		readTargetFn: readTargetPoseFn,
	});
	yield* animator.animateFx({
		actor,
		channel: "pose",
		curve: {
			bounce: 0.14,
			kind: "spring",
		},
		durationMs,
		onCompleteFn: () => {
			if (!actor.closed) {
				const latest = runSyncFn(surface.readActorPoseFx(actor.item)) ?? pose;
				latest.layer.add(actor.container);
			}
			onCompleteFn?.();
		},
		// Layout settling has no follow-up leg: a dropped final frame must still
		// land on the latest target before releasing the pose channel.
		readPoseFn: (progress) => (progress === 1 ? readTargetPoseFn() : readPoseFn(progress)),
	});
});

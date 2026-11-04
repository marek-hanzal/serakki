import { Effect } from "effect";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { animateRetargetablePoseFx } from "~/tile-rendering/fx/animateRetargetablePoseFx";
import { readSettleDurationMsFn } from "~/tile-interaction/fn/readSettleDurationMsFn";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";

interface Props {
	readonly actor: TileActor;
	readonly animator: ActorAnimator;
	readonly onCompleteFn?: () => void;
	readonly surface: MainInteractionSurface;
}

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
	actor.cursor = readActorCursorFn({
		phase: "idle",
		item: actor.item,
	});
	const durationMs = readSettleDurationMsFn({
		fromX: actor.container.position.x,
		fromY: actor.container.position.y,
		tileSize: pose.size,
		toX: pose.x,
		toY: pose.y,
	});
	const readTargetFn = () => runSyncFn(surface.readActorPoseFx(actor.item)) ?? pose;
	yield* animateRetargetablePoseFx({
		actor,
		animator,
		target: pose,
		readTargetFn,
		readSizeFn: () => readTargetFn().size,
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
	});
});

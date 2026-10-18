import { Effect } from "effect";

import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { destroyActorVisualFx } from "~/tile-rendering/fx/destroyActorVisualFx";

/** Cancels every visual revision before physically destroying one actor instance exactly once. */
export const destroyTileActorFx = Effect.fn("destroyTileActorFx")(function* (actor: PixiTileActor) {
	if (actor.container.destroyed) return;
	actor.visualTransitionGeneration += 1;
	// Each visual retires before its parent, even when another native destructor fails.
	yield* Array.from(actor.visuals)
		.reduce(
			(cleanupFx, visual) => cleanupFx.pipe(Effect.ensuring(destroyActorVisualFx(visual))),
			Effect.void,
		)
		.pipe(
			Effect.ensuring(
				Effect.sync(() => {
					actor.visuals.clear();
					actor.pendingVisual = null;
				}),
			),
			Effect.ensuring(
				Effect.sync(() =>
					actor.container.destroy({
						children: true,
					}),
				),
			),
		);
});

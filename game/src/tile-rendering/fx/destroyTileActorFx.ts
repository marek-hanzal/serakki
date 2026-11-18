import { Effect } from "effect";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import { destroyActorVisualFx } from "~/tile-rendering/fx/destroyActorVisualFx";

/** Cancels every visual revision before physically destroying one actor instance exactly once. */
export const destroyTileActorFx = Effect.fn("destroyTileActorFx")(function* (actor: TileActor) {
	if (actor.closed) return;
	actor.closed = true;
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
			Effect.ensuring(Effect.sync(() => actor.container.removeFromParent())),
			Effect.ensuring(Effect.sync(() => actor.container.clear())),
			Effect.ensuring(Effect.sync(() => actor.progressBar.removeFromParent())),
			Effect.ensuring(Effect.sync(() => actor.progressBar.geometry.dispose())),
			Effect.ensuring(Effect.sync(() => actor.progressBar.material.map?.dispose())),
			Effect.ensuring(Effect.sync(() => actor.progressBar.material.dispose())),
		);
});

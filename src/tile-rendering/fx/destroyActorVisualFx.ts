import { Effect } from "effect";

import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";

/** Cancels one physical visual revision before destroying its private display tree exactly once. */
export const destroyActorVisualFx = Effect.fn("destroyActorVisualFx")(function* (
	visual: ActorVisual,
) {
	if (visual.container.destroyed) return;
	// Mesh destruction clears its geometry reference; retire every RenderLayer attachment before buffers.
	const geometries = [
		visual.primaryShadow.geometry,
		visual.compositeShadow.geometry,
		visual.primaryNightShadow.geometry,
		visual.compositeNightShadow.geometry,
	];
	const releaseGeometriesFx = geometries.reduce(
		(cleanupFx, geometry) =>
			cleanupFx.pipe(Effect.ensuring(Effect.sync(() => geometry.destroy(true)))),
		Effect.void,
	);
	yield* runVisualReadinessFx({
		kind: "cancel",
		visual,
	}).pipe(
		Effect.ensuring(
			Effect.sync(() =>
				visual.container.destroy({
					children: true,
				}),
			),
		),
		Effect.ensuring(Effect.sync(() => visual.releaseTexturesFn())),
		Effect.ensuring(Effect.sync(() => visual.unitsFadeFilter.destroy())),
		Effect.ensuring(releaseGeometriesFx),
	);
});

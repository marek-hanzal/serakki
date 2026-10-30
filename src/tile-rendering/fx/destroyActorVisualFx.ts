import { Effect } from "effect";

import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";

/** Cancels one physical visual revision before destroying its private display tree exactly once. */
export const destroyActorVisualFx = Effect.fn("destroyActorVisualFx")(function* (
	visual: ActorVisual,
) {
	if (visual.container.destroyed) return;
	yield* runVisualReadinessFx({
		kind: "cancel",
		visual,
	}).pipe(
		Effect.ensuring(visual.primaryLighting.closeFx),
		Effect.ensuring(visual.compositeLighting.closeFx),
		Effect.ensuring(visual.primaryGlow?.closeFx ?? Effect.void),
		Effect.ensuring(visual.compositeGlow?.closeFx ?? Effect.void),
		Effect.ensuring(
			Effect.sync(() =>
				visual.container.destroy({
					children: true,
				}),
			),
		),
		// Detached mask handles must retire before their borrowed texture leases.
		Effect.ensuring(Effect.sync(() => visual.primaryShadow.destroy())),
		Effect.ensuring(Effect.sync(() => visual.compositeShadow.destroy())),
		Effect.ensuring(Effect.sync(() => visual.releaseTexturesFn())),
	);
});

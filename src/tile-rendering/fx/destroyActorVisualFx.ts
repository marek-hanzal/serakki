import { Effect } from "effect";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";

/** Cancel readiness before retiring private GPU objects and finally their borrowed image leases. */
export const destroyActorVisualFx = Effect.fn("destroyActorVisualFx")(function* (
	visual: ActorVisual,
) {
	if (visual.closed) return;
	visual.closed = true;
	yield* runVisualReadinessFx({
		kind: "cancel",
		visual,
	}).pipe(
		Effect.ensuring(visual.primaryLighting.closeFx),
		Effect.ensuring(visual.primaryGlow?.closeFx ?? Effect.void),
		Effect.ensuring(Effect.sync(() => visual.container.removeFromParent())),
		Effect.ensuring(Effect.sync(() => visual.container.clear())),
		Effect.ensuring(Effect.sync(() => visual.primary.geometry.dispose())),
		Effect.ensuring(Effect.sync(() => visual.primaryOcclusion.geometry.dispose())),
		Effect.ensuring(Effect.sync(() => visual.primaryOcclusion.material.dispose())),
		Effect.ensuring(Effect.sync(() => visual.badge.geometry.dispose())),
		Effect.ensuring(Effect.sync(() => visual.badge.material.map?.dispose())),
		Effect.ensuring(Effect.sync(() => visual.badge.material.dispose())),
		Effect.ensuring(Effect.sync(visual.releaseTexturesFn)),
	);
});

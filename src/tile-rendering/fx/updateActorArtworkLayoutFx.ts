import { Effect } from "effect";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";

/** Place the full image's bottom-center on the actor's ground anchor, independent of alpha. */
export const updateActorArtworkLayoutFx = Effect.fnUntraced(function* (visual: ActorVisual) {
	return yield* Effect.sync(() => {
		const size = Math.max(1, visual.size * tileArtworkScale * visual.item.artworkScale);
		const previous = visual.artworkLayout;
		const layout =
			previous !== undefined && previous.size === size
				? previous
				: {
						size,
					};
		if (layout !== previous) {
			visual.primary.scale.set(size, size, 1);
			visual.primary.position.set(0, 0, 0);
			visual.artworkLayout = layout;
		}
		return layout;
	});
});

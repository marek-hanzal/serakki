import { Effect } from "effect";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";

/** Anchor the base canvas at its bottom-center, then scale artwork around that canvas's center. */
export const updateActorArtworkLayoutFx = Effect.fnUntraced(function* (visual: ActorVisual) {
	return yield* Effect.sync(() => {
		const baseSize = visual.size * tileArtworkScale;
		const size = Math.max(1, baseSize * visual.item.artworkScale);
		const centerY = baseSize / 2;
		const previous = visual.artworkLayout;
		const layout =
			previous !== undefined && previous.size === size && previous.centerY === centerY
				? previous
				: {
						size,
						centerY,
					};
		if (layout !== previous) {
			visual.primary.scale.set(size, size, 1);
			visual.primary.position.set(0, centerY - size / 2, 0);
			visual.artworkLayout = layout;
		}
		return layout;
	});
});

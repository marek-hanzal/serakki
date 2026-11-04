import { Effect } from "effect";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";

/** Align visible horizontal center and bottom to the actor's ground anchor, without trimming any map. */
export const updateActorArtworkLayoutFx = Effect.fnUntraced(function* (visual: ActorVisual) {
	return yield* Effect.sync(() => {
		const imageSize = visual.size * tileArtworkScale;
		const inset = (imageSize * (1 - visual.item.artworkScale)) / 2;
		const size = Math.max(1, imageSize - inset * 2);
		const bounds = visual.alphaBounds;
		const x = bounds === undefined ? 0 : (0.5 - (bounds.left + bounds.right) / 2) * size;
		const y = bounds === undefined ? 0 : (bounds.bottom - 1) * size;
		const visibleWidth = bounds === undefined ? size : (bounds.right - bounds.left) * size;
		const visibleHeight = bounds === undefined ? size : (bounds.bottom - bounds.top) * size;
		const previous = visual.artworkLayout;
		const layout =
			previous !== undefined &&
			previous.inset === inset &&
			previous.size === size &&
			previous.x === x &&
			previous.y === y &&
			previous.visibleWidth === visibleWidth &&
			previous.visibleHeight === visibleHeight
				? previous
				: {
						inset,
						size,
						x,
						y,
						visibleWidth,
						visibleHeight,
					};
		if (layout !== previous) {
			visual.primary.scale.set(size, size, 1);
			visual.primary.position.set(x, y, 0);
			visual.artworkLayout = layout;
		}
		if (visual.badge.visible)
			visual.badge.position.set(
				visibleWidth / 2 - visual.badge.scale.x / 2 - size * 0.05,
				visibleHeight - visual.badge.scale.y / 2 - size * 0.05,
				1,
			);
		return layout;
	});
});

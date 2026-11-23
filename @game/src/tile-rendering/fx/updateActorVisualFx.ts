import { Effect } from "effect";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";

export namespace updateActorVisualFx {
	export interface Props {
		readonly item: TileActorItem;
		readonly size: number;
		readonly visual: ActorVisual;
	}
}

/**
 * Updates one retained face's authored geometry without replacing its texture leases: the base
 * canvas is anchored at its bottom-center and the artwork scales around that canvas's center.
 * Returns whether the artwork layout changed.
 */
export const updateActorVisualFx = Effect.fnUntraced(function* ({
	item,
	size,
	visual,
}: updateActorVisualFx.Props) {
	return yield* Effect.sync(() => {
		visual.item = item;
		visual.size = size;
		const baseSize = size * tileArtworkScale;
		const artworkSize = Math.max(1, baseSize * item.artworkScale);
		const centerY = baseSize / 2;
		const previous = visual.artworkLayout;
		if (previous !== undefined && previous.size === artworkSize && previous.centerY === centerY)
			return false;
		visual.primary.scale.set(artworkSize, artworkSize, 1);
		visual.primary.position.set(0, centerY - artworkSize / 2, 0);
		visual.artworkLayout = {
			size: artworkSize,
			centerY,
		};
		return true;
	});
});

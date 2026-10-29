import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Projects the immutable face of one canonical item for retained renderer motion. */
export const readTileActorVisualFx = Effect.fnUntraced(function* ({
	game,
	item,
}: {
	readonly game: Pick<GameEngine, "getResourceUrlFn">;
	readonly item: ItemSchema.Type;
}) {
	const sourceIds = item.artwork.default;
	return {
		itemUid: item.uid,
		...(item.lighting === undefined
			? {}
			: {
					lighting: item.lighting,
				}),
		artworkScale: item.artwork.scale,
		...(item.artwork.effect === undefined
			? {}
			: {
					effect: {
						color: item.artwork.effect.color,
						scale: item.artwork.effect.scale,
						offsetX: item.artwork.effect.offsetX,
						offsetY: item.artwork.effect.offsetY,
						intensity: item.artwork.effect.intensity,
						blend: item.artwork.effect.blend,
						sourceUrl: game.getResourceUrlFn(item.artwork.effect.artworkUid),
					},
				}),
		sourceUrl: game.getResourceUrlFn(sourceIds[0]),
		...(sourceIds[1] === undefined
			? {}
			: {
					compositeUrl: game.getResourceUrlFn(sourceIds[1]),
				}),
	} satisfies TileActorVisual;
});

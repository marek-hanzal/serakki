import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";

/** Projects the immutable face of one canonical item for retained renderer motion. */
export const readTileActorVisualFx = Effect.fnUntraced(function* ({
	game,
	item,
}: {
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	readonly item: ItemSchema.Type;
}) {
	const material = yield* resolveArtworkMaterialFx({
		materialUid: item.artwork.materialUid,
		config: game.config,
		getResourceUrlFn: game.getResourceUrlFn,
	});
	return {
		itemUid: item.uid,
		...(item.lighting === undefined
			? {}
			: {
					lighting: item.lighting,
				}),
		artworkScale: item.artwork.scale,
		material,
	} satisfies TileActorVisual;
});

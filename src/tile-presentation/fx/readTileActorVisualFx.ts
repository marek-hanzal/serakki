import { Effect } from "effect";
import { readGameItemMaterialFx } from "~/game-view/fx/readGameItemMaterialFx";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

/** One committed read selects the complete face; definitions have no invented runtime subject. */
export const readTileActorVisualFx = Effect.fnUntraced(function* ({
	game,
	item,
	subject,
}: {
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	readonly item: ItemSchema.Type;
	readonly subject?: {
		readonly runtime: RuntimeSchema.Type;
		/** The exact live Item from this committed Runtime, never a retained/deleted subject. */
		readonly item: RuntimeItemSchema.Type;
	};
}) {
	const definition = subject?.item.item ?? item;
	const materialUid = yield* readGameItemMaterialFx({
		item,
		subject,
	}).pipe(Effect.provideService(GameConfigFx, game.config));
	const material = yield* resolveArtworkMaterialFx({
		materialUid,
		config: game.config,
		getResourceUrlFn: game.getResourceUrlFn,
	});
	return {
		itemUid: definition.uid,
		...(definition.lighting === undefined
			? {}
			: {
					lighting: definition.lighting,
				}),
		artworkScale: definition.artwork.scale,
		material,
	} satisfies TileActorVisual;
});

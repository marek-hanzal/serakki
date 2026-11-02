import { Effect } from "effect";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";

/** Hydrates presentation from one remote actor and the immutable host catalog; never reads the engine. */
export const readTileActorFromViewFx = Effect.fnUntraced(function* ({
	actor,
	space,
	game,
}: {
	readonly actor: GameViewSchema.Actor;
	readonly space: string;
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
}) {
	const item = game.config.itemById.get(actor.itemUid);
	if (item === undefined)
		return yield* new ItemNotFoundError({
			itemUid: actor.itemUid,
		});
	return {
		id: actor.id,
		revision: actor.revision,
		itemUid: actor.itemUid,
		location: {
			scope: "board",
			space,
			position: actor.position,
		},
		material: yield* resolveArtworkMaterialFx({
			materialUid: actor.materialUid,
			config: game.config,
			getResourceUrlFn: game.getResourceUrlFn,
		}),
		artworkScale: item.artwork.scale,
		lighting: item.lighting,
		running: actor.running,
		shortcutAvailable: actor.shortcutAvailable,
		progressRatio: actor.progressRatio,
		badgeCount: actor.badgeCount,
	} satisfies TileActorItem;
});

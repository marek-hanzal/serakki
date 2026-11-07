import { Cache, Effect, Exit } from "effect";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";

export namespace createBoardActorHydratorFx {
	export interface Props {
		readonly config: Pick<GameConfig, "itemById" | "materials">;
		readonly getResourceUrlFn: (resourceUid: string) => MediaUrl;
	}
}

/** Retains only the latest Board's static hydration under one exact catalog/media lifetime. */
export const createBoardActorHydratorFx = Effect.fn("createBoardActorHydratorFx")(function* ({
	config,
	getResourceUrlFn,
}: createBoardActorHydratorFx.Props) {
	// The catalog and media capability are immutable for this scene. Cache descriptors,
	// never their temporary transport URLs; a new Game or Studio revision gets a new owner.
	const materials = yield* Cache.makeWith(
		(materialUid: string) =>
			resolveArtworkMaterialFx({
				materialUid,
				config,
				getResourceUrlFn,
			}),
		{
			capacity: Math.max(1, config.materials.length),
			timeToLive: (exit) => (Exit.isSuccess(exit) ? Infinity : 0),
		},
	);
	let closed = false;
	let retained:
		| {
				readonly board: GameViewSchema.Board;
				readonly items: readonly TileActorItem[];
				readonly byActor: ReadonlyMap<GameViewSchema.Actor, TileActorItem>;
		  }
		| undefined;
	const readFx = Effect.fnUntraced(function* (board: GameViewSchema.Board) {
		if (closed) return [];
		const previous =
			retained?.board.boardEpoch === board.boardEpoch && retained.board.space === board.space
				? retained
				: undefined;
		if (previous !== undefined && previous.board.actors === board.actors) return previous.items;
		const items: TileActorItem[] = [];
		const byActor = new Map<GameViewSchema.Actor, TileActorItem>();
		for (const actor of board.actors) {
			let item = previous?.byActor.get(actor);
			if (item === undefined) {
				const definition = config.itemById.get(actor.itemUid);
				if (definition === undefined)
					return yield* new ItemNotFoundError({
						itemUid: actor.itemUid,
					});
				item = {
					id: actor.id,
					itemUid: actor.itemUid,
					location: {
						scope: "board",
						space: board.space,
						position: actor.position,
					},
					material: yield* Cache.get(materials, actor.materialUid),
					artworkScale: definition.artwork.scale,
					lighting: definition.lighting,
					running: actor.running,
					shortcutAvailable: actor.shortcutAvailable,
					progressRatio: actor.progressRatio,
					badgeCount: actor.badgeCount,
				};
			}
			byActor.set(actor, item);
			items.push(item);
		}
		// Replace bindings only after complete hydration succeeds. Removed values retain
		// no cache entry, and new Actor references always supply fresh live metadata.
		retained = {
			board,
			items,
			byActor,
		};
		return items;
	});
	return {
		readFx,
		closeFx: Effect.gen(function* () {
			closed = true;
			retained = undefined;
			yield* Cache.invalidateAll(materials);
		}),
	};
});

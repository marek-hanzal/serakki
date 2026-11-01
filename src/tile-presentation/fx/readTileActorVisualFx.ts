import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";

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
	let definition = item;
	let materialUid = item.artwork.materialUid;
	if (subject !== undefined) {
		const live = subject.item;
		definition = live.item;
		materialUid = definition.artwork.materialUid;
		if ((definition.artwork.alternatives?.length ?? 0) > 0) {
			const { origin } = yield* readItemPhysicalContextFx({
				item: live,
				runtime: subject.runtime,
			});
			for (const alternative of definition.artwork.alternatives ?? []) {
				const condition = yield* evaluateConditionFx({
					conditionUid: alternative.conditionUid,
					definitions: definition,
					origin,
					subjectItemId: live.id,
					subject: live,
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(subject.runtime),
					}),
					Effect.provideService(GameConfigFx, game.config),
				);
				if (condition.active) {
					materialUid = alternative.materialUid;
					break;
				}
			}
		}
	}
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

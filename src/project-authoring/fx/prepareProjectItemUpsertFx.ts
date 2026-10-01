import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertTemplateReferencesFx } from "~/project-authoring/fx/assertTemplateReferencesFx";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";

/** Compose an admitted Item edit, then validate its project-wide template and Line identities. */
export const prepareProjectItemUpsertFx = Effect.fn("prepareProjectItemUpsertFx")(function* (
	previous: GameConfig,
	item: ItemSchema.Type,
) {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...serializeGameConfigFn(previous),
			items: {
				...Object.fromEntries(previous.itemById),
				[item.uid]: item,
			},
		}),
	);
	yield* assertTemplateReferencesFx(config, previous, "upsert-item");
	yield* assertUniqueLineUidsFx(config, "upsert-item");
	return config;
});

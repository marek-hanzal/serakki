import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Requires an existing test definition without cloning it or hiding an absent catalog entry. */
export const requireConfigItem = (config: GameConfig, itemUid: IdSchema.Type) => {
	const item = config.itemById.get(itemUid);
	if (item === undefined) throw new Error(`Expected test Item definition ${itemUid}.`);
	return item;
};

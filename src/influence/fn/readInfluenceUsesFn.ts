import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";

export namespace readInfluenceUsesFn {
	export interface Use {
		readonly item: ItemSchema.Type;
		readonly production: ProductionSchema.Type;
	}
}

/** Each authored Production is one consumer, regardless of the current runtime Condition result. */
export const readInfluenceUsesFn = (
	influenceUid: string,
	config: Pick<GameConfig, "itemById">,
): ReadonlyArray<readInfluenceUsesFn.Use> => {
	const uses: readInfluenceUsesFn.Use[] = [];
	for (const item of config.itemById.values())
		for (const production of item.production?.lines ?? [])
			if (production.influences?.includes(influenceUid))
				uses.push({
					item,
					production,
				});
	return uses;
};

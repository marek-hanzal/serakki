import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export namespace readInfluenceUsesFn {
	export interface Use {
		readonly item: ItemSchema.Type;
		readonly line: LineSchema.Type;
	}
}

/** Each authored Line is one consumer, regardless of the current runtime Condition result. */
export const readInfluenceUsesFn = (
	influenceUid: string,
	config: Pick<GameConfig, "itemById">,
): ReadonlyArray<readInfluenceUsesFn.Use> => {
	const uses: readInfluenceUsesFn.Use[] = [];
	for (const item of config.itemById.values())
		for (const line of item.lines)
			if (line.influences?.includes(influenceUid))
				uses.push({
					item,
					line,
				});
	return uses;
};

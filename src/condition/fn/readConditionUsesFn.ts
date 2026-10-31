import type { GameConfig } from "~/game-config/type/GameConfig";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export namespace readConditionUsesFn {
	export type Use =
		| {
				readonly type: "line";
				readonly item: ItemSchema.Type;
				readonly line: LineSchema.Type;
				readonly fields: ReadonlyArray<(typeof LineConditionFields)[number]>;
		  }
		| {
				readonly type: "influence";
				readonly influence: InfluenceSchema.Type;
		  };
}

/** A Line is one consumer even when several of its permission/veto fields use this Condition. */
export const readConditionUsesFn = (
	conditionUid: string,
	config: Pick<GameConfig, "itemById" | "influences">,
): ReadonlyArray<readConditionUsesFn.Use> => {
	const uses: readConditionUsesFn.Use[] = [];
	for (const item of config.itemById.values()) {
		for (const line of item.lines) {
			const fields = LineConditionFields.filter((field) => line[field] === conditionUid);
			if (fields.length > 0)
				uses.push({
					type: "line",
					item,
					line,
					fields,
				});
		}
	}
	for (const influence of config.influences)
		if (influence.conditionUid === conditionUid)
			uses.push({
				type: "influence",
				influence,
			});
	return uses;
};

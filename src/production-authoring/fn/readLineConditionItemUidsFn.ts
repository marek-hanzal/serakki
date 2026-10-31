import type { GameConfig } from "~/game-config/type/GameConfig";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { match, P } from "ts-pattern";

/** Authored query references for Studio previews and search, without evaluating their requirements. */
export const readLineConditionItemUidsFn = (
	line: Pick<LineSchema.Type, "enable" | "disable" | "show" | "hide">,
	catalog: Pick<GameConfig, "conditions" | "ruleSets">,
): ReadonlyArray<string> => {
	const itemUids = new Set<string>();
	for (const field of LineConditionFields) {
		const conditionUid = line[field];
		const condition = catalog.conditions.find(({ uid }) => uid === conditionUid);
		for (const reference of condition?.ruleSets ?? []) {
			const ruleSet = catalog.ruleSets.find(({ uid }) => uid === reference.ruleSetUid);
			for (const rule of ruleSet?.rules ?? [])
				match(rule)
					.with(
						{
							query: P.select(),
						},
						(query) => itemUids.add(query.selector.itemUid),
					)
					.otherwise(() => undefined);
		}
	}
	return [
		...itemUids,
	];
};

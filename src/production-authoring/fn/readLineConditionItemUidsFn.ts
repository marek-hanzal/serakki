import type { GameConfig } from "~/game-config/type/GameConfig";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { match, P } from "ts-pattern";

/** Authored query references for Studio previews and search, without evaluating their requirements. */
export const readLineConditionItemUidsFn = (
	line: Pick<LineSchema.Type, "enable" | "disable" | "show" | "hide" | "influences">,
	catalog: Pick<GameConfig, "conditions" | "ruleSets" | "influences">,
): ReadonlyArray<string> => {
	const itemUids = new Set<string>();
	const conditionUids = new Set([
		...LineConditionFields.map((field) => line[field]),
		...(line.influences ?? []).flatMap((influenceUid) => {
			const influence = catalog.influences.find(({ uid }) => uid === influenceUid);
			return influence === undefined
				? []
				: [
						influence.conditionUid,
					];
		}),
	]);
	for (const conditionUid of conditionUids) {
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

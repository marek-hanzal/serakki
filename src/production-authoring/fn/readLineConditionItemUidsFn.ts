import type { GameConfig } from "~/game-config/type/GameConfig";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";

/** Authored query references for Studio previews and search, without evaluating their requirements. */
export const readLineConditionItemUidsFn = (
	line: Pick<LineSchema.Type, "enable" | "disable" | "show" | "hide" | "influences">,
	catalog: Pick<GameConfig, "conditions" | "ruleSets" | "influences">,
): ReadonlyArray<string> =>
	readConditionItemUidsFn(
		[
			...LineConditionFields.map((field) => line[field]),
			...(line.influences ?? []).flatMap((influenceUid) => {
				const influence = catalog.influences.find(({ uid }) => uid === influenceUid);
				return influence === undefined
					? []
					: [
							influence.conditionUid,
						];
			}),
		],
		catalog,
	);

import { isMatching } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Exact authored occurrences used by deletion and usage presentation across Studio and MCP. */
export const readAtmosphereRuleReferencesFn = (
	config: GameConfig,
	atmosphereUid: IdSchema.Type,
) => {
	const owners = [
		...[
			...config.itemById.values(),
		].map((owner) => ({
			ownerKind: "item" as const,
			owner,
		})),
		...(config.spaces ?? []).map((owner) => ({
			ownerKind: "space" as const,
			owner,
		})),
	];
	return owners.flatMap(({ ownerKind, owner }) =>
		owner.conditions.flatMap((condition) =>
			condition.ruleSets.flatMap((ruleSet) =>
				ruleSet.rules.flatMap((rule, ruleIndex) =>
					isMatching(
						{
							type: "time-fact",
							atmosphereUid,
						},
						rule,
					)
						? [
								{
									ownerKind,
									ownerUid: owner.uid,
									ownerTitle: owner.title,
									conditionUid: condition.uid,
									ruleSetUid: ruleSet.uid,
									ruleSetTitle: ruleSet.title,
									ruleIndex,
								},
							]
						: [],
				),
			),
		),
	);
};

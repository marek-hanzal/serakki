import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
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
			readConditionNodesFn(condition.root).flatMap(
				({ node: rule, index: ruleIndex, parent }) =>
					isMatching(
						{
							type: "atmosphere-point",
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
									ruleSetUid: parent?.uid,
									ruleSetTitle: parent?.title || condition.title,
									ruleIndex,
									pointUid: rule.pointUid,
								},
							]
						: [],
			),
		),
	);
};

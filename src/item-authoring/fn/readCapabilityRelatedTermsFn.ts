import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readLineConditionItemUidsFn } from "~/production-authoring/fn/readLineConditionItemUidsFn";
import { match, P } from "ts-pattern";

const readRuleItemUidsFn = (rules: ReadonlyArray<ProductionDraft.Rule>): ReadonlyArray<string> =>
	rules.flatMap(({ when }) =>
		when.flatMap((condition) =>
			match(condition)
				.with(
					{
						query: P.select(),
					},
					(query) => [
						query.selector.itemUid,
					],
				)
				.otherwise(() => []),
		),
	);

/** Indexes authored references only; it never expands the related items' own capabilities. */
export const readCapabilityRelatedTermsFn = (
	capability: ProductionDraft.Line | ProductionDraft.Merge,
	config: GameConfig,
	items: GameConfig["itemById"] = config.itemById,
): readonly string[] => {
	const inputs = match(capability)
		.with(
			{
				input: P.array(P._),
			},
			(line) => [
				...line.input.map(({ query }) => query.selector.itemUid),
				...readLineConditionItemUidsFn(line, config),
			],
		)
		.with(
			{
				action: "space",
				effect: P.union("replace", "stack"),
			},
			({ result }) => [
				result,
			],
		)
		.with(
			{
				action: "space",
			},
			() => [],
		)
		.otherwise((merge) => [
			merge.target.itemUid,
			...match(merge)
				.with(
					{
						effect: P.union("replace", "stack"),
					},
					({ result }) => [
						result,
					],
				)
				.otherwise(() => []),
		]);
	const sets = capability.outcome ?? [];
	const outcomes = sets.flatMap(({ roll }) => roll.flatMap(({ outcome }) => outcome));
	const ids = new Set([
		...inputs,
		...readRuleItemUidsFn(sets.flatMap(({ rules }) => rules)),
		...outcomes.flatMap((outcome) => [
			...match(outcome)
				.with(
					{
						type: P.union("item", "stack"),
					},
					({ itemUid }) => [
						itemUid,
					],
				)
				.otherwise(() => []),
			...readRuleItemUidsFn(outcome.rules),
		]),
	]);
	return [
		...new Set(
			[
				...ids,
			].flatMap((id) => [
				id,
				items.get(id)?.title ?? id,
			]),
		),
	];
};

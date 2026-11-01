import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readLineConditionItemUidsFn } from "~/production-authoring/fn/readLineConditionItemUidsFn";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import { match, P } from "ts-pattern";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Indexes authored references only; it never expands the related items' own capabilities. */
export const readCapabilityRelatedTermsFn = (
	capability: ProductionDraft.Line | ProductionDraft.Merge,
	config: GameConfig,
	logic: Pick<ItemSchema.Type, "conditions" | "ruleSets">,
	items: GameConfig["itemById"] = config.itemById,
): readonly string[] => {
	const definitions = [
		...items.values(),
	];
	const selectorTermsFn = (selector: SelectorSchema.Type) =>
		match(selector)
			.with(
				{
					type: "item",
				},
				({ itemUid }) => [
					itemUid,
				],
			)
			.with(
				{
					type: "group",
				},
				({ group }) => [
					group,
					...selectItemsFn({
						items: definitions,
						selector,
					}).map(({ uid }) => uid),
				],
			)
			.exhaustive();
	const inputs = match(capability)
		.with(
			{
				input: P.array(P._),
			},
			(line) => [
				...line.input.flatMap((input) =>
					match(input)
						.with(
							{
								type: "materials",
							},
							({ query }) => selectorTermsFn(query.selector),
						)
						.with(
							{
								type: "counter",
								target: {
									type: "query",
								},
							},
							({ target }) => [
								target.query.selector.itemUid,
							],
						)
						.with(
							{
								type: "counter",
								target: {
									type: "self",
								},
							},
							() => [],
						)
						.exhaustive(),
				),
				...readLineConditionItemUidsFn(line, logic, definitions),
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
			...selectorTermsFn(merge.target),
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
		...readConditionItemUidsFn(
			[
				...sets.flatMap((set) => OutcomeConditionFields.map((field) => set[field])),
				...outcomes.flatMap((outcome) =>
					OutcomeConditionFields.map((field) => outcome[field]),
				),
			],
			logic,
			definitions,
		),
		...outcomes.flatMap((outcome) =>
			match(outcome)
				.with(
					{
						type: P.union("item", "stack"),
					},
					({ itemUid }) => [
						itemUid,
					],
				)
				.otherwise(() => []),
		),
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

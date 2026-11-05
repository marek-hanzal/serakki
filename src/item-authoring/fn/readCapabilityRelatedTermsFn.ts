import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readLineConditionItemUidsFn } from "~/production-authoring/fn/readLineConditionItemUidsFn";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import { match, P } from "ts-pattern";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";

/** Search follows only authored local references, never the related Items' own behavior. */
export const readCapabilityRelatedTermsFn = (
	capability: ProductionDraft.Line | ProductionDraft.Interaction,
	config: GameConfig,
	logic: Pick<ItemSchema.Type, "conditions"> & {
		readonly lines?: readonly ProductionDraft.Line[];
	},
	items: GameConfig["itemById"] = config.itemById,
): readonly string[] => {
	const definitions = [
		...items.values(),
	];
	const selectorTermsFn = (selector: SelectorSchema.Type) =>
		match(selector)
			.with(
				{
					type: "any",
				},
				() => [
					"Any",
				],
			)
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
	const references = match(capability)
		.with(
			{
				on: P.union("apply", "receive"),
			},
			(interaction) => [
				...(interaction.dragged ?? []),
				...(interaction.receiver ?? []),
			],
		)
		.otherwise(() => []);
	const lines = match(capability)
		.with(
			{
				input: P.array(P._),
			},
			(line) => [
				line,
			],
		)
		.otherwise(() =>
			references.flatMap(
				({ lineUid }) => logic.lines?.filter(({ uid }) => uid === lineUid) ?? [],
			),
		);
	const target = match(capability)
		.with(
			{
				on: P.union("apply", "receive"),
			},
			({ selector }) => selectorTermsFn(selector),
		)
		.otherwise(() => []);
	const sets = lines.flatMap((line) => readOutcomeSetsFn(line.outcome));
	const outcomes = sets.flatMap((set) =>
		readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome),
	);
	const conditionUids = new Set([
		...lines.flatMap((line) => LineConditionFields.map((field) => line[field])),
		...sets.flatMap((set) =>
			match(set)
				.with(
					{
						enable: P.string,
						disable: P.string,
					},
					(gated) => OutcomeConditionFields.map((field) => gated[field]),
				)
				.otherwise(() => []),
		),
		...outcomes.flatMap((outcome) => [
			...Object.values(readOutcomeConditionsFn(outcome) ?? {}),
			...(outcome.type === "lock"
				? [
						outcome.unlock,
					]
				: []),
		]),
	]);
	const spaceTerms = logic.conditions
		.filter(({ uid }) => conditionUids.has(uid))
		.flatMap(({ ruleSets }) =>
			ruleSets.flatMap(({ rules }) =>
				rules.flatMap((rule) =>
					match(rule)
						.with(
							{
								type: "in-space",
							},
							({ spaceUid }) => [
								spaceUid,
								config.spaces.find(({ uid }) => uid === spaceUid)?.title ??
									spaceUid,
							],
						)
						.otherwise(() => []),
				),
			),
		);
	const ids = new Set([
		...target,
		...lines.flatMap((line) => [
			...readLineConditionItemUidsFn(line, logic, definitions),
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
					.otherwise(() => []),
			),
		]),
		...readConditionItemUidsFn(
			[
				...sets.flatMap((set) =>
					match(set)
						.with(
							{
								enable: P.string,
								disable: P.string,
							},
							(gated) => OutcomeConditionFields.map((field) => gated[field]),
						)
						.otherwise(() => []),
				),
				...outcomes.flatMap((outcome) =>
					Object.values(readOutcomeConditionsFn(outcome) ?? {}),
				),
			],
			logic,
			definitions,
		),
		...outcomes.flatMap((outcome) =>
			match(outcome)
				.with(
					{
						type: "replace",
					},
					{
						type: "item",
						subject: "item",
					},
					({ itemUid }) => [
						itemUid,
					],
				)
				.otherwise(() => []),
		),
	]);
	return [
		...new Set(spaceTerms),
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

import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readConditionItemUidsFn } from "~/condition/fn/readConditionItemUidsFn";
import { match, P } from "ts-pattern";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";

/** Search follows only authored local references, never the related Items' own behavior. */
export const readCapabilityRelatedTermsFn = (
	capability: ProductionDraft.Line | ProductionDraft.Interaction,
	config: GameConfig,
	logic: Pick<ItemSchema.Type, "conditions">,
	useConditionUids: readonly string[] = [],
): readonly string[] => {
	const items = config.itemById;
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
	const candidates = match(capability)
		.with(
			{
				on: P.union("apply", "receive"),
			},
			(interaction) => [
				...readInteractionLinesFn(interaction.dragged),
				...readInteractionLinesFn(interaction.receiver),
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
		.otherwise(() => candidates);
	const target = match(capability)
		.with(
			{
				on: P.union("apply", "receive"),
			},
			({ selector }) => selectorTermsFn(selector),
		)
		.otherwise(() => []);
	const direct = match(capability)
		.with(
			{
				on: P.union("apply", "receive"),
			},
			(interaction) =>
				readInteractionOutcomeEntriesFn({
					interactions: [
						interaction,
					],
				}).map(({ outcome }) => outcome),
		)
		.otherwise(() => []);
	const sets = lines.flatMap((line) => readOutcomeSetsFn(line.outcome));
	const outcomes = [
		...sets.flatMap((set) => readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome)),
		...direct.flatMap(({ outcome }) => outcome),
	];
	const conditionUids = new Set([
		...useConditionUids,
		...direct.flatMap(({ available }) =>
			available === undefined
				? []
				: [
						available,
					],
		),
		...match(capability)
			.with(
				{
					on: P.union("apply", "receive"),
					available: P.string,
				},
				({ available }) => [
					available,
				],
			)
			.otherwise(() => []),
		...candidates.flatMap(({ available }) =>
			available === undefined
				? []
				: [
						available,
					],
		),
		...sets.flatMap((set) =>
			match(set)
				.with(
					{
						available: P.string,
					},
					({ available }) => [
						available,
					],
				)
				.otherwise(() => []),
		),
		...outcomes.flatMap((outcome) => [
			...(outcome.available === undefined
				? []
				: [
						outcome.available,
					]),
			...(outcome.type === "lock" && outcome.unlock !== undefined
				? [
						outcome.unlock,
					]
				: []),
		]),
	]);
	const spaceTerms = logic.conditions
		.filter(({ uid }) => conditionUids.has(uid))
		.flatMap(({ root }) =>
			readConditionNodesFn(root).flatMap(({ node: rule }) =>
				match(rule)
					.with(
						{
							type: "in-space",
						},
						({ spaceUid }) => [
							spaceUid,
							config.spaces.find(({ uid }) => uid === spaceUid)?.title ?? spaceUid,
						],
					)
					.otherwise(() => []),
			),
		);
	const ids = new Set([
		...target,
		...lines.flatMap((line) => [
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
							target.itemUid,
						],
					)
					.otherwise(() => []),
			),
		]),
		...readConditionItemUidsFn(
			[
				...conditionUids,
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

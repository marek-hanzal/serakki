import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readConditionItemUidsFn } from "~studio/condition/fn/readConditionItemUidsFn";
import { match, P } from "ts-pattern";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { readInteractionOutcomeEntriesFn } from "~studio/item-apply-receive/fn/readInteractionOutcomeEntriesFn";

/** Search follows only authored local references, never the related Items' own behavior. */
export const readCapabilityRelatedTermsFn = (
	capability: ProductionDraft.Line | ProductionDraft.Interaction,
	config: GameConfig,
	logic: Pick<ItemSchema.Type, "conditions">,
	useConditionUids: readonly number[] = [],
): readonly (string | number)[] => {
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
				({ groupUid }) => [
					groupUid,
					config.groups.find(({ uid }) => uid === groupUid)?.title ?? "",
					...selectItemsFn({
						items: definitions,
						selector,
					}).map(({ uid }) => uid),
				],
			)
			.exhaustive();
	const lines = match(capability)
		.with(
			{
				input: P.array(P._),
			},
			(line) => [
				line,
			],
		)
		.otherwise(() => []);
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
	const sets = [
		...lines.flatMap((line) => readOutcomeSetsFn(line.outcome)),
		...direct.flatMap((plan) => readOutcomeSetsFn(plan)),
	];
	const outcomes = [
		...sets.flatMap((set) => readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome)),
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
					available: P.number,
				},
				({ available }) => [
					available,
				],
			)
			.otherwise(() => []),
		...[
			...lines.map(({ outcome }) => outcome),
			...direct,
		].flatMap((plan) =>
			plan?.type === "roll-set"
				? plan.sets.flatMap(({ available }) =>
						available === undefined
							? []
							: [
									available,
								],
					)
				: [],
		),

		...outcomes.flatMap((outcome) => [
			...(outcome.available === undefined
				? []
				: [
						outcome.available,
					]),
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
				typeof id === "number" ? (items.get(id)?.title ?? id) : id,
			]),
		),
	];
};

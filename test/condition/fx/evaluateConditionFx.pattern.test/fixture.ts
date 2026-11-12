import { Effect } from "effect";
import { logicConfig, evaluateFx } from "../evaluateConditionFx.test/fixture";
import {
	itemFn,
	runtimeFn,
	water,
	ownerDefinition,
} from "~test/item-query/fx/queryFx.snapshot.test/fixture";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

export const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
export const away = readSpaceInstanceIdFn({
	spaceUid: "away",
});
export const boardAtFn = (x: number, y: number, space = home): BoardLocationSchema.Type => ({
	space,
	position: {
		x,
		y,
	},
});
export const origin = boardAtFn(2, 2);
const signal = {
	...water,
	groups: [
		"signal",
	],
};
const prepared = {
	...logicConfig,
	itemById: new Map([
		[
			ownerDefinition.uid,
			ownerDefinition,
		],
		[
			signal.uid,
			signal,
		],
	]),
	spaces: [
		...logicConfig.spaces.map((space) => ({
			...space,
			width: 5,
			height: 5,
		})),
		{
			...logicConfig.spaces[0]!,
			uid: "masked",
			width: 5,
			height: 5,
			mask: [
				{
					x: 3,
					y: 2,
				},
			],
		},
	],
	groups: [
		{
			uid: "signal",
			title: "signal",
		},
	],
};
export const cells: PatternRuleSchema.Type["cells"] = [
	{
		dx: 1,
		dy: 0,
		expect: {
			type: "item",
			itemUid: "water",
		},
	},
	{
		dx: -1,
		dy: -1,
		expect: {
			type: "group",
			groupUid: "signal",
		},
	},
	{
		dx: 0,
		dy: 1,
		expect: {
			type: "any",
		},
	},
	{
		dx: 1,
		dy: 1,
		expect: "empty",
	},
];

// This resolver snapshot proves observation semantics, not ownership admission or material availability.
const initial = runtimeFn([
	itemFn("origin", origin, ownerDefinition),
	itemFn("right", boardAtFn(3, 2), signal),
	itemFn("diagonal", boardAtFn(1, 1), signal),
	itemFn("any", boardAtFn(2, 3), ownerDefinition),
	itemFn("ignored", boardAtFn(3, 1), signal),
	itemFn("remote", boardAtFn(1, 2, away), signal),
	itemFn("holder", boardAtFn(1, 2), ownerDefinition),
]);
export const world = {
	...initial,
	spaceUidByInstance: {
		...initial.spaceUidByInstance,
		[away]: "away",
	},
};

export const readPatternFx = ({
	runtime = world,
	expected = cells,
	at = origin,
	contextRuntime,
}: {
	readonly runtime?: RuntimeSchema.Type;
	readonly expected?: PatternRuleSchema.Type["cells"];
	readonly at?: BoardLocationSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
} = {}) =>
	evaluateFx(
		{
			conditionUid: "pattern",
			definitions: {
				uid: "owner",
				conditions: [
					{
						uid: "pattern",
						title: "Pattern",
						root: ConditionSchema.shape.root.parse({
							type: "group" as const,
							operator: "and" as const,
							uid: "pattern",
							title: "Pattern",
							children: [
								{
									type: "pattern",
									cells: expected,
									hint: "Not aligned",
								},
							],
							not: false,
						}),
					},
				],
			},
			origin: at,
			contextRuntime,
		},
		prepared,
		Effect.succeed(runtime),
	);

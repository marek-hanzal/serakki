import { Effect } from "effect";
import { logicConfig, evaluateFx } from "../evaluateConditionFx.test/fixture";
import {
	itemFn,
	runtimeFn,
	water,
	ownerDefinition,
	QueryTestUids,
	QueryRuntimeIds,
} from "~test/item-query/fx/queryFx.snapshot.test/fixture";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export const PatternTestUids = {
	masked: 204,
	signal: 701,
	pattern: 2001,
	patternGroup: 2101,
} as const;
export const PatternRuntimeIds = {
	origin: 3001,
	right: 3002,
	diagonal: 3003,
	any: 3004,
	ignored: 3005,
	remote: 3006,
	holder: 3007,
	wrongFirst: 3010,
	lateBlocker: 3011,
	remoteEmpty: 3012,
	corner: 3013,
} as const;
export const home = QueryRuntimeIds.home;
export const away = QueryRuntimeIds.away;
export const boardAtFn = (
	x: number,
	y: number,
	space: BoardLocationSchema.Type["space"] = home,
): BoardLocationSchema.Type => ({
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
		PatternTestUids.signal,
	],
};
const prepared = {
	...logicConfig,
	itemById: new Map<number, ItemSchema.Type>([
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
			uid: PatternTestUids.masked,
			width: 5,
			height: 5,
			mask: [
				{
					x: 3,
					y: 2,
				},
			],
		},
	].map((space) => ({
		...space,
		topology: compileSpaceTopologyFn(space),
	})),
	groups: [
		{
			uid: PatternTestUids.signal,
			title: "Signal",
		},
	],
};
export const cells: PatternRuleSchema.Type["cells"] = [
	{
		dx: 1,
		dy: 0,
		expect: {
			type: "item",
			itemUid: QueryTestUids.water,
		},
	},
	{
		dx: -1,
		dy: -1,
		expect: {
			type: "group",
			groupUid: PatternTestUids.signal,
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
	itemFn(PatternRuntimeIds.origin, origin, ownerDefinition),
	itemFn(PatternRuntimeIds.right, boardAtFn(3, 2), signal),
	itemFn(PatternRuntimeIds.diagonal, boardAtFn(1, 1), signal),
	itemFn(PatternRuntimeIds.any, boardAtFn(2, 3), ownerDefinition),
	itemFn(PatternRuntimeIds.ignored, boardAtFn(3, 1), signal),
	itemFn(PatternRuntimeIds.remote, boardAtFn(1, 2, away), signal),
	itemFn(PatternRuntimeIds.holder, boardAtFn(1, 2), ownerDefinition),
]);
export const world = {
	...initial,
	spaces: [
		...initial.spaces,
		{
			id: away,
			ownerId: 0,
			creatingDef: QueryTestUids.away,
			activeDef: QueryTestUids.away,
		},
	],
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
			conditionUid: PatternTestUids.pattern,
			definitions: {
				uid: QueryTestUids.owner,
				conditions: [
					{
						uid: PatternTestUids.pattern,
						title: "Pattern",
						root: ConditionSchema.shape.root.parse({
							type: "group" as const,
							operator: "and" as const,
							uid: PatternTestUids.patternGroup,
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

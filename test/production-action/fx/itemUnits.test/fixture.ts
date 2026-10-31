import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, type Layer, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { ItemUnitsIssueReasonEnumSchema } from "~/game-runtime/schema/ItemUnitsIssueReasonEnumSchema";

export {
	Effect,
	GameConfigSchema,
	GameEventEnumSchema,
	ItemUnitsIssueReasonEnumSchema,
	Result,
	RuntimeCheckIssueEnumSchema,
	StateSchema,
	checkRuntimeFx,
	describe,
	expect,
	fromRuntimeFn,
	fromStateFx,
	it,
	CommittedTransitionsFx,
	readRuntimeFx,
	runTickRuntimeByFx,
	spawnItemFx,
	startLineFx,
	startLineRuntimeFx,
	useGameFx,
};

export type { RuntimeSchema };

export const readLineRunFx = ({
	executionUid,
	ownerItemId,
}: {
	readonly executionUid: string;
	readonly ownerItemId: string;
}) =>
	Effect.gen(function* () {
		return yield* resolveLineRunFx({
			executionUid,
			ownerItemId,
			runtime: yield* readRuntimeFx(),
		});
	});

export const value = (value: number) => ({
	min: value,
	max: value,
});

export const drop = (itemId: string) => ({
	type: "item" as const,
	itemUid: itemId,
	quantity: value(1),
	placement: "drop" as const,
	...constantOutcomeConditions,
});

export const outcome = (...itemIds: string[]) => [
	{
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed" as const,
				outcome: itemIds.map(drop),
			},
		],
	},
];

export const targetUnitInput = (itemId: string) => ({
	type: "units" as const,
	query: {
		selector: {
			type: "item" as const,
			itemUid: itemId,
		},
		distance: "close" as const,
	},
	units: {
		from: "target" as const,
		cost: 1,
	},
});

export const base = ({ id }: { id: string }) => ({
	uid: id,

	title: id,
	description: id,
	ui: "default" as const,
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const terminationLineFn = (uid: string, result: ReturnType<typeof outcome>) => ({
	...constantLineConditions,
	uid,
	title: "Depletion",
	input: [],
	outcome: result,
});

export const unitsConfig = GameConfigSchema.parse({
	...constantConditions,
	materials: [
		"producer:shrine",
		"producer:double-target",
		"producer:mixed-unit",
		"producer:overdrawn",
		"producer:lumberjack",
		"units:self-well",
		"units:tree",
		"units:sapling",
		"units:empty",
		"item:gift",
		"item:dust",
		"item:log",
		"item:seed",
		"item:blocker",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:item-units",
		title: "Item units",
		board: {
			width: 4,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		"producer:shrine": {
			...base({
				id: "producer:shrine",
			}),
			lines: [
				terminationLineFn("line:shrine:depletion", outcome("item:dust")),
				{
					...constantLineConditions,
					uid: "line:shrine:pray",
					title: "Pray",
					description: "Use one shrine unit.",
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:shrine",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
					],
					outcome: outcome("item:gift"),
				},
			],
			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: "line:shrine:pray",
						lineUid: "line:shrine:pray",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			units: {
				amount: 2,
				lines: [
					{
						lineUid: "line:shrine:depletion",
						weight: 1,
					},
				],
			},
		},
		"producer:double-target": {
			...base({
				id: "producer:double-target",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:double-target:work",
					title: "Double work",
					description: "Spend two target costs.",
					input: [
						targetUnitInput("units:tree"),
						targetUnitInput("units:tree"),
					],
				},
				{
					...constantLineConditions,
					uid: "line:double-target:saplings",
					title: "Double sapling work",
					description: "Spend two sapling target costs.",
					input: [
						targetUnitInput("units:sapling"),
						targetUnitInput("units:sapling"),
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:double-target:work",
						lineUid: "line:double-target:work",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:double-target:saplings",
						lineUid: "line:double-target:saplings",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"producer:mixed-unit": {
			...base({
				id: "producer:mixed-unit",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:mixed-unit:work",
					title: "Mixed unit",
					description: "Spend self and target units.",
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:mixed-unit",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
						{
							type: "units",
							query: {
								selector: {
									type: "item",
									itemUid: "units:empty",
								},
								distance: "close",
							},
							units: {
								from: "target",
								cost: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:mixed-unit:work",
						lineUid: "line:mixed-unit:work",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			units: {
				amount: 2,
				lines: [],
			},
		},
		"producer:overdrawn": {
			...base({
				id: "producer:overdrawn",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:overdrawn:work",
					title: "Overdrawn",
					description: "Costs two units but owns one.",
					input: [
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:overdrawn",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
						{
							type: "units" as const,
							query: {
								distance: "self" as const,
								selector: {
									type: "item" as const,
									itemUid: "producer:overdrawn",
								},
							},
							units: {
								from: "self",
								cost: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:overdrawn:work",
						lineUid: "line:overdrawn:work",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			units: {
				amount: 1,
				lines: [],
			},
		},
		"producer:lumberjack": {
			...base({
				id: "producer:lumberjack",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:lumberjack:work",
					title: "Work",
					description: "Spend one nearby target unit.",
					input: [
						targetUnitInput("units:tree"),
					],
					outcome: outcome("item:log"),
				},
				{
					...constantLineConditions,
					uid: "line:lumberjack:sapling",
					title: "Sapling work",
					description: "Spend one nearby sapling unit.",
					input: [
						targetUnitInput("units:sapling"),
					],
					outcome: outcome("item:log"),
				},
				{
					...constantLineConditions,
					uid: "line:lumberjack:messy",
					title: "Messy work",
					description: "Spend one nearby messy units unit.",
					input: [
						targetUnitInput("units:messy"),
					],
					outcome: outcome("item:log"),
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:lumberjack:work",
						lineUid: "line:lumberjack:work",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:lumberjack:sapling",
						lineUid: "line:lumberjack:sapling",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:lumberjack:messy",
						lineUid: "line:lumberjack:messy",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"units:self-well": {
			...base({
				id: "units:self-well",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:self-well:water",
					title: "Water",
					description: "Spend one unit from this well.",
					input: [
						{
							type: "units",
							query: {
								selector: {
									type: "item",
									itemUid: "units:self-well",
								},
								distance: "self",
							},
							units: {
								from: "target",
								cost: 1,
							},
						},
					],
					outcome: outcome("item:gift"),
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:self-well:water",
						lineUid: "line:self-well:water",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			units: {
				amount: 2,
				lines: [],
			},
		},
		"units:tree": {
			...base({
				id: "units:tree",
			}),
			lines: [],
			units: {
				amount: 2,
				lines: [],
			},
		},
		"units:sapling": {
			...base({
				id: "units:sapling",
			}),
			lines: [
				terminationLineFn("line:sapling:depletion", outcome("item:seed")),
			],
			units: {
				amount: 1,
				lines: [
					{
						lineUid: "line:sapling:depletion",
						weight: 1,
					},
				],
			},
		},
		"units:empty": {
			...base({
				id: "units:empty",
			}),
			lines: [],
			units: {
				amount: 1,
				lines: [],
			},
		},
		"item:gift": {
			...base({
				id: "item:gift",
			}),
			lines: [],
		},
		"item:dust": {
			...base({
				id: "item:dust",
			}),
			lines: [],
		},
		"item:log": {
			...base({
				id: "item:log",
			}),
			lines: [],
		},
		"item:seed": {
			...base({
				id: "item:seed",
			}),
			lines: [],
		},
		"item:blocker": {
			...base({
				id: "item:blocker",
			}),
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 4,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 4,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-2",
			title: "room-2",
			width: 4,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

export const run = <A, E>(
	effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof GameLayerFx>>>,
) =>
	Effect.runSync(
		effect.pipe(
			useGameFx({
				config: unitsConfig,
			}),
		),
	);

export const board = (x: number, y = 0) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { constantLineConditions } from "~test/condition/support/constantConditions";

export const space = readSpaceInstanceIdFn({
	spaceUid: "start",
});
const interval = {
	intervalMs: 100,
	lines: [
		{
			lineUid: "repeat",
			weight: 1,
		},
	],
};
const line = {
	uid: "repeat",
	title: "Repeat",
	input: [],
	...constantLineConditions,
};
export const loaded = prepareGameConfigFn({
	...startTestConfig,
	items: {
		...startTestConfig.items,
		tree: {
			...startTestConfig.items.tree,
			interval,
			lines: [
				line,
			],
			counters: [
				{
					uid: "energy",
					title: "Energy",
					initial: 2,
					min: 0,
					max: 10,
				},
			],
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:always",
					lines: interval.lines,
				},
			],
		},
	},
	spaces: startTestConfig.spaces.map((definition) =>
		definition.uid === "start"
			? {
					...definition,
					conditions: startTestConfig.items.tree.conditions,
					interval,
					lines: [
						line,
					],
				}
			: definition,
	),
});

export const createRuntimeFn = (): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: space,
	spaceUidByInstance: {
		[space]: "start",
	},
	spaceExecutionByInstance: {
		[space]: {
			generation: "generation:start",
			schedule: {
				remainingIntervalMs: 100,
				pulseSequence: 0,
			},
		},
	},
	items: [
		"a",
		"b",
		"c",
	].map((id, x) => ({
		id,
		item: loaded.itemById.get("tree")!,
		revision: `revision:${id}`,
		location: {
			scope: "board",
			space,
			position: {
				x,
				y: 0,
			},
		},
		schedule: {
			remainingIntervalMs: 100,
			pulseSequence: 0,
		},
		counters: {
			energy: {
				value: 2,
				min: 0,
				max: 10,
			},
		},
		reactions: {
			watch: {
				status: "armed",
				sequence: 0,
			},
		},
	})),
	jobs: [],
	jobQueue: [],
	defaultProductionByOwnerItemId: {},
});

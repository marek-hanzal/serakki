import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

export const space = readSpaceInstanceIdFn({
	spaceUid: "start",
});
const line = {
	uid: "repeat",
	title: "Repeat",
	input: [],
};
const interval = {
	intervalMs: 100,
	lines: [
		{
			...line,
			weight: 1,
		},
	],
};
export const loaded = prepareGameConfigFn({
	...startTestConfig,
	items: {
		...startTestConfig.items,
		tree: {
			...startTestConfig.items.tree,
			interval: [
				{
					uid: "interval",
					...interval,
				},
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
					conditionUid: "condition:daytime",
					type: "roll",
					roll: [
						{
							chance: 0,
							outcome: [
								{
									type: "time",
									time: 0,
								},
							],
						},
					],
				},
			],
		},
	},
	spaces: startTestConfig.spaces.map((definition) =>
		definition.uid === "start"
			? {
					...definition,
					conditions: startTestConfig.items.tree.conditions,
					interval: [
						{
							uid: "interval",
							...interval,
							lines: [
								{
									...line,
									uid: "space:repeat",
									weight: 1,
								},
							],
						},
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
				interval: {
					remainingMs: 100,
					pulseSequence: 0,
				},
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
			interval: {
				remainingMs: 100,
				pulseSequence: 0,
			},
		},
		counters: {
			energy: {
				value: 2,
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

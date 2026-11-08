import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

export const space = readSpaceInstanceIdFn({
	spaceUid: "start",
});
const interval = {
	intervalMs: 100,
	type: "sequence" as const,
	outcome: [],
};
export const loaded = prepareGameConfigFn({
	...startTestConfig,
	counters: [
		{
			uid: "energy",
			title: "Energy",
		},
	],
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
					initial: 2,
					min: 0,
					max: 10,
				},
			],
		},
	},
	spaces: startTestConfig.spaces.map((definition) =>
		definition.uid === "start"
			? {
					...definition,
				}
			: definition,
	),
});

export const createRuntimeFn = (): RuntimeSchema.Type => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: space,
	spaceUidByInstance: {
		[space]: "start",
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
				min: 0,
				max: 10,
				value: 2,
			},
		},
	})),
	jobs: [],
});

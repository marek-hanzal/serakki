import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { startTestConfig, StartTestUids } from "~test/game-start/support/startTestConfig";

export const ValidationUids = {
	energy: 201,
	interval: 202,
} as const;
export const ValidationIds = {
	space: 101,
	ownedSpace: 102,
	first: 1001,
	second: 1002,
	third: 1003,
	missing: 9999,
} as const;
const space = ValidationIds.space;
const interval = {
	intervalMs: 100,
	type: "sequence" as const,
	outcome: [],
};
export const loaded = prepareGameConfigFn({
	...startTestConfig,
	counters: [
		{
			uid: ValidationUids.energy,
			title: "Energy",
		},
	],
	items: {
		...startTestConfig.items,
		[StartTestUids.tree]: {
			...startTestConfig.items[StartTestUids.tree],
			interval: [
				{
					uid: ValidationUids.interval,
					...interval,
				},
			],

			counters: [
				{
					uid: ValidationUids.energy,
					initial: 2,
					min: 0,
					max: 10,
				},
			],
		},
	},
	spaces: startTestConfig.spaces.map((definition) =>
		definition.uid === StartTestUids.start
			? {
					...definition,
				}
			: definition,
	),
});

export const createStateFn = (): z.infer<typeof StateSchema> => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: space,
	spaces: [
		{
			id: space,
			ownerId: 0,
			creatingDef: StartTestUids.start,
			activeDef: StartTestUids.start,
		},
	],
	items: [
		ValidationIds.first,
		ValidationIds.second,
		ValidationIds.third,
	].map((id, x) => ({
		id,
		itemUid: StartTestUids.tree,
		revision: id + 1000,
		location: {
			space,
			position: {
				x,
				y: 0,
			},
		},
		schedule: {
			[ValidationUids.interval]: {
				remainingMs: 100,
			},
		},
		counters: {
			[ValidationUids.energy]: {
				min: 0,
				max: 10,
				value: 2,
			},
		},
	})),
	jobs: [],
});

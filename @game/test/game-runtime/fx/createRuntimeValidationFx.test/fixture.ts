import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const ValidationUids = {
	tree: 11,
	start: 21,
	remote: 22,
	empty: 23,
	missingSpace: 25,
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
const U = ValidationUids;
const space = ValidationIds.space;

/** One Interval and Counter owner; `homeUid` is the configured global start Space. */
export const createValidationConfigFn = (homeUid: number = U.start) =>
	prepareGameConfigFn(
		createTestConfigFn({
			counters: [
				{
					uid: U.energy,
					title: "Energy",
				},
			],
			start: {
				timeOfDayMs: 43_200_000,
				currentSpaceUid: homeUid,
				initialSpaceUids: [
					homeUid,
				],
			},
			items: [
				{
					uid: U.tree,
					interval: [
						{
							uid: U.interval,
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
					],
					counters: [
						{
							uid: U.energy,
							initial: 2,
							min: 0,
							max: 10,
						},
					],
				},
			],
			spaces: [
				U.start,
				U.remote,
				U.empty,
			].map((uid) => ({
				uid,
				width: 3,
				height: 1,
			})),
		}),
	);
export const loaded = createValidationConfigFn();

export const createStateFn = (): z.infer<typeof StateSchema> => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	timeOfDayMs: 43_200_000,
	currentSpace: space,
	spaces: [
		{
			id: space,
			ownerId: 0,
			creatingDef: U.start,
			activeDef: U.start,
		},
	],
	items: [
		ValidationIds.first,
		ValidationIds.second,
		ValidationIds.third,
	].map((id, x) => ({
		id,
		itemUid: U.tree,
		revision: id + 1000,
		location: {
			space,
			position: {
				x,
				y: 0,
			},
		},
		schedule: {
			[U.interval]: {
				remainingMs: 100,
			},
		},
		counters: {
			[U.energy]: {
				min: 0,
				max: 10,
				value: 2,
			},
		},
	})),
	jobs: [],
});

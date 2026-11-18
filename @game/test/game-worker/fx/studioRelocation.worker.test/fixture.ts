import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

export const home = 1;
export const remote = 2;
export const firstRoom = 3;
export const secondRoom = 4;
export const nestedRoom = 5;
export const forgeId = 6;
export const toolId = 8;
export const firstBagId = 16;
export const secondBagId = 18;
export const nestedBagId = 20;
export const cargoId = 22;
export const travelerId = 24;
export const RelocationTestUids = {
	charge: 1101,
	pulse: 1102,
	mergeWater: 1103,
} as const;
export const locationFn = (space: number, x = 0, y = 0) => ({
	space,
	position: {
		x,
		y,
	},
});
const base = createJobTestConfig(10_000);
export const config = GameConfigSchema.parse({
	...base,
	counters: [
		{
			uid: RelocationTestUids.charge,
			title: "Charge",
		},
	],
	spaces: base.spaces.map((space) => ({
		...space,
		mask: [
			{
				x: 4,
				y: 1,
			},
		],
	})),
	items: {
		...base.items,
		[U.forge]: {
			...base.items[U.forge],
			counters: [
				{
					uid: RelocationTestUids.charge,
					min: 0,
					max: 10,
					initial: 2,
				},
			],
			interval: [
				{
					uid: RelocationTestUids.pulse,
					intervalMs: 1000,
					type: "sequence",
					outcome: [],
				},
			],
		},
		[U.tool]: {
			...base.items[U.tool],
			interactions: [
				{
					uid: RelocationTestUids.mergeWater,
					on: "receive",
					selector: {
						type: "item",
						itemUid: U.water,
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
						],
					},
				},
			],
		},
	},
});
export const checkpoint = CheckpointSchema.parse({
	sequence: 0,
	identityCursor: 25,
	random: [
		1,
		2,
		3,
		4,
	],
	state: {
		time: 720,
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: home,
		previousSpace: remote,
		spaces: [
			{
				id: home,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
			{
				id: remote,
				ownerId: 0,
				creatingDef: U.remote,
				activeDef: U.remote,
			},
			{
				id: firstRoom,
				ownerId: firstBagId,
				creatingDef: U.room7,
				activeDef: U.room7,
			},
			{
				id: secondRoom,
				ownerId: secondBagId,
				creatingDef: U.room7,
				activeDef: U.room7,
			},
			{
				id: nestedRoom,
				ownerId: nestedBagId,
				creatingDef: U.room7,
				activeDef: U.room7,
			},
		],
		items: [
			{
				id: forgeId,
				revision: 7,
				itemUid: U.forge,
				location: locationFn(home),
				counters: {
					[RelocationTestUids.charge]: {
						value: 7,
						min: -3,
						max: 25,
					},
				},
				schedule: {
					[RelocationTestUids.pulse]: {
						remainingMs: 600,
					},
				},
			},
			{
				id: toolId,
				revision: 9,
				itemUid: U.tool,
				location: locationFn(home, 4),
			},
			...[
				0,
				1,
				2,
			].map((x) => ({
				id: 10 + 2 * x,
				revision: 11 + 2 * x,
				itemUid: U.water,
				location: locationFn(home, x, 1),
			})),
			{
				id: firstBagId,
				revision: 17,
				itemUid: U.tool,
				location: locationFn(home, 1),
			},
			{
				id: secondBagId,
				revision: 19,
				itemUid: U.tool,
				location: locationFn(home, 2),
			},
			{
				id: nestedBagId,
				revision: 21,
				itemUid: U.tool,
				location: locationFn(firstRoom),
			},
			{
				id: cargoId,
				revision: 23,
				itemUid: U.water,
				location: locationFn(nestedRoom),
			},
			{
				id: travelerId,
				revision: 25,
				itemUid: U.water,
				location: locationFn(firstRoom, 1),
			},
		],
		jobs: [],
	},
});

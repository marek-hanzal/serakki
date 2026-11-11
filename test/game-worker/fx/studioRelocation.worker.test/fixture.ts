import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
export const remote = readSpaceInstanceIdFn({
	spaceUid: "remote",
});
export const firstRoom = readSpaceInstanceIdFn({
	spaceUid: "room-7",
	ownerItemId: "bag:first",
});
export const secondRoom = readSpaceInstanceIdFn({
	spaceUid: "room-7",
	ownerItemId: "bag:second",
});
export const nestedRoom = readSpaceInstanceIdFn({
	spaceUid: "room-7",
	ownerItemId: "bag:nested",
});
export const locationFn = (space: string, x = 0, y = 0) => ({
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
			uid: "charge",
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
		forge: {
			...base.items.forge,
			counters: [
				{
					uid: "charge",
					min: 0,
					max: 10,
					initial: 2,
				},
			],
			interval: [
				{
					uid: "pulse",
					intervalMs: 1000,
					type: "sequence",
					outcome: [],
				},
			],
		},
		tool: {
			...base.items.tool,
			interactions: [
				{
					uid: "merge-water",
					on: "receive",
					selector: {
						type: "item",
						itemUid: "water",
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
export const state = StateSchema.parse({
	time: 720,
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: home,
	previousSpace: remote,
	spaceUidByInstance: {
		[home]: "home",
		[remote]: "remote",
		[firstRoom]: "room-7",
		[secondRoom]: "room-7",
		[nestedRoom]: "room-7",
	},
	items: [
		{
			id: "forge",
			itemUid: "forge",
			location: locationFn(home),
			counters: {
				charge: {
					value: 7,
					min: -3,
					max: 25,
				},
			},
			schedule: {
				pulse: {
					remainingMs: 600,
					pulseSequence: 9,
				},
			},
		},
		{
			id: "tool",
			itemUid: "tool",
			location: locationFn(home, 4),
		},
		...[
			0,
			1,
			2,
		].map((x) => ({
			id: `water:${x}`,
			itemUid: "water",
			location: locationFn(home, x, 1),
		})),
		{
			id: "bag:first",
			itemUid: "tool",
			location: locationFn(home, 1),
			inventories: {
				"room-7": firstRoom,
			},
		},
		{
			id: "bag:second",
			itemUid: "tool",
			location: locationFn(home, 2),
			inventories: {
				"room-7": secondRoom,
			},
		},
		{
			id: "bag:nested",
			itemUid: "tool",
			location: locationFn(firstRoom),
			inventories: {
				"room-7": nestedRoom,
			},
		},
		{
			id: "cargo",
			itemUid: "water",
			location: locationFn(nestedRoom),
		},
		{
			id: "traveler",
			itemUid: "water",
			location: locationFn(firstRoom, 1),
		},
	],
	jobs: [],
});

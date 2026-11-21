import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

/** The largest UID `IdSchema` admits; it must stay distinct from every internal u32 sentinel. */
export const maxItemUid = 0xffff_ffff;
/** A live global Space identity whose low 32 bits alias a small identity. */
export const wideSpace = 4_294_967_345;
export const homeSpace = 1;
export const ownerItemId = 2;
export const BoundsUids = {
	forge: 11,
	water: 12,
	room: 100,
	home: 21,
	remote: 23,
	line: 101,
} as const;
const U = BoundsUids;

export const cellFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
const startFn = (uid: number) => ({
	timeOfDayMs: 43_200_000,
	currentSpaceUid: uid,
	initialSpaceUids: [
		uid,
	],
});
export const maxUidConfig = prepareGameConfigFn(
	createTestConfigFn({
		start: startFn(U.room),
		items: [
			{
				uid: 1,
			},
			{
				uid: maxItemUid,
			},
		],
		spaces: [
			{
				uid: U.room,
				width: 3,
				height: 1,
				board: [
					1,
					maxItemUid,
				].map((itemUid, x) => ({
					itemUid,
					x,
					y: 0,
				})),
			},
		],
	}),
);

/** The forge line starts unconditionally, so `production.start` issues only its Job identity. */
export const jobConfig = prepareGameConfigFn(
	createTestConfigFn({
		start: startFn(U.home),
		items: [
			{
				uid: U.forge,
				ui: "production",
				production: {
					lines: [
						{
							uid: U.line,
							title: "Run",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 1_000,
							ui: "default",
						},
					],
				},
			},
			{
				uid: U.water,
			},
		],
		spaces: [
			U.home,
			U.remote,
		].map((uid) => ({
			uid,
			width: 5,
			height: 2,
		})),
	}),
);
export const createCheckpointFn = (identityCursor: number): CheckpointSchema.Type => ({
	sequence: 3,
	identityCursor,
	random: [
		1,
		2,
		3,
		4,
	],
	state: {
		timeOfDayMs: 43_200_000,
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: homeSpace,
		previousSpace: wideSpace,
		spaces: [
			{
				id: homeSpace,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
			{
				id: wideSpace,
				ownerId: 0,
				creatingDef: U.remote,
				activeDef: U.remote,
			},
		],
		items: [
			{
				id: ownerItemId,
				revision: 3,
				itemUid: U.forge,
				location: cellFn(homeSpace, 0),
			},
			{
				id: 4,
				revision: 5,
				itemUid: U.water,
				location: cellFn(wideSpace, 1),
			},
		],
		jobs: [],
	},
});

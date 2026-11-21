import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

export const U = {
	tree: 11,
	start: 21,
	room9: 22,
	active: 23,
	focus: 71,
	ambient: 81,
	missing: 99,
} as const;
export const config = GameConfigSchema.parse({
	...createTestConfigFn({
		counters: [
			{
				uid: U.focus,
				title: "Focus",
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.start,
			initialSpaceUids: [
				U.start,
			],
		},
		items: [
			{
				uid: U.tree,
			},
		],
		spaces: [
			U.start,
			U.room9,
		].map((uid) => ({
			uid,
			width: 3,
			height: 3,
		})),
	}),
	music: {
		defaultPlaylistUid: U.ambient,
		playlists: {
			[U.ambient]: {
				title: "Ambient",
				tracks: [],
			},
		},
	},
});

export const state = StateSchema.parse({
	timeOfDayMs: 64_797_750,
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: 1,
	currentPlaylistUid: U.ambient,
	spaces: [
		{
			id: 1,
			ownerId: 0,
			creatingDef: U.start,
			activeDef: U.start,
		},
	],
	items: [
		{
			id: 2,
			revision: 3,
			itemUid: U.tree,
			location: {
				space: 1,
				position: {
					x: 1,
					y: 2,
				},
			},
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.tree,
			location: {
				space: 1,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	],

	jobs: [],
});

export const checkpointFn = <State>(state: State) => ({
	sequence: 11,
	identityCursor: 1_000_000,
	random: [
		1,
		2,
		3,
		4,
	] satisfies GameRandomStateSchema.Type,
	state,
});
export const admitFx = (state: unknown, loaded = config) =>
	readEngineAdmissionFx({
		config: prepareGameConfigFn(loaded),
		checkpoint: checkpointFn(state),
	});

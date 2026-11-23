import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

interface PlaylistInput {
	type: "playlist";
	playlistUid?: number | string;
}

/* Operand bytes go directly to Construct. The producer has no starting instance. */
export const createPlaylistConstructInputsFn = () => {
	const config = createSessionConfigFn();
	config.spaces[0]!.board = [];
	const base = readCoreGameConfigFn(prepareGameConfigFn(config));
	const owner = base.items[1]!;
	const line = owner.production!.lines[0]!;
	const playlist: PlaylistInput = {
		type: "playlist",
		playlistUid: 80,
	};
	const missing = {
		...playlist,
		playlistUid: 999,
	};
	const sequenceFn = (effect: PlaylistInput) => ({
		type: "sequence",
		outcome: [
			effect,
		],
	});
	const rollFn = (effect: PlaylistInput) => ({
		type: "roll",
		roll: [
			{
				chance: 0,
				outcome: [
					effect,
				],
			},
		],
	});
	const constructFn = ({
		recipe = playlist,
		apply = playlist,
		receive = playlist,
		interval = playlist,
	}: Partial<Record<"recipe" | "apply" | "receive" | "interval", PlaylistInput>> = {}) => ({
		config: {
			...base,
			music: {
				defaultPlaylistUid: 80,
				playlists: {
					80: {},
				},
			},
			items: {
				...base.items,
				[owner.uid]: {
					...owner,
					production: {
						lines: [
							{
								...line,
								outcome: {
									type: "roll-set",
									sets: [
										{
											...rollFn(recipe),
											weight: 1,
										},
									],
								},
							},
						],
					},
					interactions: [
						{
							uid: 81,
							on: "apply",
							selector: {
								type: "any",
							},
							dragged: sequenceFn(apply),
						},
						{
							uid: 82,
							on: "receive",
							selector: {
								type: "any",
							},
							receiver: rollFn(receive),
						},
					],
					interval: [
						{
							uid: 83,
							intervalMs: 100,
							...sequenceFn(interval),
						},
					],
				},
			},
		},
		preferences: {
			simpleMode: false,
		},
		initial: {
			kind: "new",
			random: [
				1,
				2,
				3,
				4,
			],
		},
	});
	return {
		valid: constructFn(),
		invalid: [
			[
				"unknown playlist in a zero-chance Recipe roll of a weighted set",
				constructFn({
					recipe: missing,
				}),
			],
			[
				"unknown playlist in the dragged Apply branch",
				constructFn({
					apply: missing,
				}),
			],
			[
				"missing UID in the receiver Receive roll",
				constructFn({
					receive: {
						type: "playlist",
					},
				}),
			],
			[
				"string UID in the receiver Receive roll",
				constructFn({
					receive: {
						...playlist,
						playlistUid: "80",
					},
				}),
			],
			[
				"unknown playlist in an Interval",
				constructFn({
					interval: missing,
				}),
			],
		] as const,
	};
};

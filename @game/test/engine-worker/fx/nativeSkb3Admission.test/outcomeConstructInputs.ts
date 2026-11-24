import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

interface PlaylistInput {
	type: "playlist";
	playlistUid?: number | string;
}

/* Operand bytes go directly to Construct. The producer has no starting instance. */
export const createOutcomeConstructInputsFn = () => {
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
	const rollFn = (effect: PlaylistInput, chance: number | string = 0) => ({
		type: "roll",
		roll: [
			{
				chance,
				outcome: [
					effect,
				],
			},
		],
	});
	const weightedFn = ({
		effect = playlist,
		chance = 0,
		weight = 1,
	}: {
		effect?: PlaylistInput;
		chance?: number | string;
		weight?: number;
	} = {}) => ({
		type: "roll-set",
		sets: [
			{
				...rollFn(effect, chance),
				weight,
			},
		],
	});
	const constructFn = ({
		recipe = weightedFn(),
		apply = sequenceFn(playlist),
		receive = rollFn(playlist),
		interval = sequenceFn(playlist),
	}: Partial<Record<"recipe" | "apply" | "receive" | "interval", object>> = {}) => ({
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
								outcome: recipe,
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
							dragged: apply,
						},
						{
							uid: 82,
							on: "receive",
							selector: {
								type: "any",
							},
							receiver: receive,
						},
					],
					interval: [
						{
							uid: 83,
							intervalMs: 100,
							...interval,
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
					recipe: weightedFn({
						effect: missing,
					}),
				}),
			],
			[
				"unknown playlist in the dragged Apply branch",
				constructFn({
					apply: sequenceFn(missing),
				}),
			],
			[
				"missing UID in the receiver Receive roll",
				constructFn({
					receive: rollFn({
						type: "playlist",
					}),
				}),
			],
			[
				"string UID in the receiver Receive roll",
				constructFn({
					receive: rollFn({
						...playlist,
						playlistUid: "80",
					}),
				}),
			],
			[
				"unknown playlist in an Interval",
				constructFn({
					interval: sequenceFn(missing),
				}),
			],
			[
				"chance above 100 in a nested Recipe roll",
				constructFn({
					recipe: weightedFn({
						chance: 101,
					}),
				}),
			],
			[
				"negative chance in the receiver Receive roll",
				constructFn({
					receive: rollFn(playlist, -1),
				}),
			],
			[
				"string chance in the receiver Receive roll",
				constructFn({
					receive: rollFn(playlist, "50"),
				}),
			],
			[
				"zero weight in the Recipe's only set",
				constructFn({
					recipe: weightedFn({
						weight: 0,
					}),
				}),
			],
			[
				"weight above 128 in the dragged Apply branch",
				constructFn({
					apply: weightedFn({
						weight: 129,
					}),
				}),
			],
		] as const,
	};
};

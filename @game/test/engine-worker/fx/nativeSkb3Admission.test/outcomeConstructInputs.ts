// long-file: 465 lines; the malformed Outcome cases share one dormant Item and its Recipe, contact and Interval plans at the Construct boundary.
import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/* Operand bytes go directly to Construct. The producer has no starting instance. */
export const createOutcomeConstructInputsFn = () => {
	const config = createSessionConfigFn();
	config.spaces[0]!.board = [];
	const base = readCoreGameConfigFn(prepareGameConfigFn(config));
	const owner = base.items[1]!;
	const line = owner.production!.lines[0]!;
	const counterUid = 84;
	const foreignConditionUid = 85;
	const ownConditionUid = 86;
	const other = base.items[2]!;
	const counterRule = {
		type: "counter",
		counterUid,
		min: 0,
		hasHint: false,
	};
	const playlist = {
		type: "playlist",
		playlistUid: 80,
	};
	const missing = {
		...playlist,
		playlistUid: 999,
	};
	const sequenceFn = (effect: object) => ({
		type: "sequence",
		outcome: [
			effect,
		],
	});
	const rollFn = (effect: object, chance: number | string = 0) => ({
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
		available,
	}: {
		effect?: object;
		chance?: number | string;
		weight?: number;
		available?: number;
	} = {}) => ({
		type: "roll-set",
		sets: [
			{
				...rollFn(effect, chance),
				weight,
				available,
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
			counters: [
				{
					uid: counterUid,
				},
			],
			music: {
				defaultPlaylistUid: 80,
				playlists: {
					80: {},
				},
			},
			items: {
				...base.items,
				[other.uid]: {
					...other,
					conditions: [
						{
							uid: foreignConditionUid,
							root: counterRule,
						},
					],
				},
				[owner.uid]: {
					...owner,
					conditions: [
						{
							uid: ownConditionUid,
							root: counterRule,
						},
					],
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
	const spawn = {
		type: "item",
		subject: "item",
		itemUid: other.uid,
		quantity: {
			min: 1,
			max: 1,
		},
	};
	const target = {
		type: "position",
		spaceUid: base.start.currentSpaceUid,
		x: 0,
		y: 0,
	};
	const staticFaults = [
		[
			"time outside the game day",
			{
				type: "time",
				timeOfDayMs: 86_400_000,
			},
		],
		[
			"unknown Atmosphere",
			{
				type: "atmosphere",
				atmosphereUid: 999,
				durationMs: 0,
			},
		],
		[
			"Atmosphere transition longer than a day",
			{
				type: "atmosphere",
				atmosphereUid: base.atmospheres[0]!.uid,
				durationMs: 86_400_001,
			},
		],
		[
			"unbound transfer Counter",
			{
				type: "counter-transfer",
				counterUid: 999,
			},
		],
		[
			"Counter delta below range",
			{
				type: "counter",
				counterUid,
				delta: -1_000_001,
			},
		],
		[
			"foreign effect Condition",
			{
				...playlist,
				available: foreignConditionUid,
			},
		],
		[
			"unknown Replace Item",
			{
				type: "replace",
				itemUid: 999,
			},
		],
		[
			"unknown navigation Space",
			{
				type: "space",
				space: {
					type: "space",
					spaceUid: 999,
				},
			},
		],
		[
			"unknown named reset Space",
			{
				type: "space-reset",
				spaceUid: target.spaceUid,
				targetSpaceUid: 999,
			},
		],
		[
			"unknown Move Group",
			{
				type: "move",
				target: {
					type: "group",
					groupUid: 999,
				},
			},
		],
		[
			"unknown Outcome type",
			{
				type: "unknown",
			},
		],
		[
			"positioned Drop and destination together",
			{
				...spawn,
				target,
				destination: "previous",
			},
		],
		[
			"positioned Drop beyond the initial layout",
			{
				...spawn,
				target: {
					...target,
					x: base.spaces[0]!.width,
				},
			},
		],
		[
			"empty spawn quantity",
			{
				...spawn,
				quantity: {
					min: 0,
					max: 1,
				},
			},
		],
		[
			"scalar spawn quantity",
			{
				...spawn,
				quantity: 1,
			},
		],
		[
			"spawn with explicit null destination",
			{
				...spawn,
				destination: null,
			},
		],
		[
			"Self Drop with a spawn quantity",
			{
				type: "item",
				subject: "self",
				quantity: spawn.quantity,
			},
		],
		[
			"Recipe Drop with a contact-only Inventory owner",
			{
				...spawn,
				destination: {
					type: "inventory",
					spaceUid: target.spaceUid,
					owner: "interaction-target",
				},
			},
		],
		[
			"existing Recipe of a different Item than the Order query",
			{
				type: "order",
				productionUid: line.uid,
				target: {
					type: "query",
					itemUid: other.uid,
					distance: "any",
				},
			},
		],
	] as const;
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
			...staticFaults.map(
				([name, effect]) =>
					[
						name,
						constructFn({
							recipe: weightedFn({
								effect,
							}),
						}),
					] as const,
			),
			[
				"foreign contact Condition",
				constructFn({
					apply: {
						...sequenceFn(playlist),
						available: foreignConditionUid,
					},
				}),
			],
			[
				"foreign weighted set Condition",
				constructFn({
					recipe: weightedFn({
						available: foreignConditionUid,
					}),
				}),
			],
			[
				"Condition on the Recipe completion plan root",
				constructFn({
					recipe: {
						...sequenceFn(playlist),
						available: ownConditionUid,
					},
				}),
			],
			[
				"Move in a contact branch",
				constructFn({
					receive: rollFn({
						type: "move",
					}),
				}),
			],
			[
				"nested weighted sets",
				constructFn({
					recipe: {
						type: "roll-set",
						sets: [
							weightedFn(),
						],
					},
				}),
			],
		] as const,
	};
};

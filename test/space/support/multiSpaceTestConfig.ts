import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const MultiSpaceTestUids = {
	log: 11,
	blocker: 12,
	interactionSource: 13,
	interactionTarget: 14,
	worker: 15,
	temporary: 16,
	home: 21,
	room2: 22,
	room3: 23,
	remote: 24,
	atmosphere: 31,
	hero: 41,
	logArtwork: 51,
	blockerArtwork: 52,
	interactionSourceArtwork: 53,
	interactionTargetArtwork: 54,
	workerArtwork: 55,
	temporaryArtwork: 56,
	logMaterial: 61,
	blockerMaterial: 62,
	interactionSourceMaterial: 63,
	interactionTargetMaterial: 64,
	workerMaterial: 65,
	temporaryMaterial: 66,
	run: 101,
	apply: 201,
	phase: 301,
} as const;
const U = MultiSpaceTestUids;
const baseItem = (id: number, title: string, materialUid: number, daytime: number) => ({
	ui: "detail",
	trigger: "open",
	uid: id,
	title,
	description: title,
	...timeConditions({
		daytime,
		daytimeRuleSet: daytime + 1,
		nighttime: daytime + 2,
		nighttimeRuleSet: daytime + 3,
	}),
	artwork: {
		scale: 0.8,
		materialUid,
	},
});

const guaranteedOutput = (itemId: number) => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			roll: [
				{
					chance: 1 as const,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
						},
					],
				},
			],
		},
	],
});

export const multiSpaceTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.logMaterial, U.logArtwork, "artwork:log"),
		createTestMaterial(U.blockerMaterial, U.blockerArtwork, "artwork:blocker"),
		createTestMaterial(
			U.interactionSourceMaterial,
			U.interactionSourceArtwork,
			"artwork:interactionSource",
		),
		createTestMaterial(
			U.interactionTargetMaterial,
			U.interactionTargetArtwork,
			"artwork:interactionTarget",
		),
		createTestMaterial(U.workerMaterial, U.workerArtwork, "artwork:worker"),
		createTestMaterial(U.temporaryMaterial, U.temporaryArtwork, "artwork:temporary"),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:multi-space",
		title: "Multi-space test",
		defaultSpaceSize: {
			width: 3,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.log]: {
			...baseItem(U.log, "log", U.logMaterial, 1001),
		},
		[U.blocker]: {
			...baseItem(U.blocker, "blocker", U.blockerMaterial, 1011),
		},
		[U.interactionSource]: {
			...baseItem(
				U.interactionSource,
				"interactionSource",
				U.interactionSourceMaterial,
				1021,
			),
			interactions: [
				{
					uid: U.apply,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.interactionTarget,
					},
					dragged: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		},
		[U.interactionTarget]: {
			...baseItem(
				U.interactionTarget,
				"interactionTarget",
				U.interactionTargetMaterial,
				1031,
			),
		},
		[U.worker]: {
			...baseItem(U.worker, "worker", U.workerMaterial, 1041),

			production: {
				lines: [
					{
						uid: U.run,
						title: "Run",
						description: "Produces one log.",
						input: [],
						outcome: guaranteedOutput(U.log),
						runtimeMs: 200,
						ui: "default",
					},
				],
			},
		},
		[U.temporary]: {
			...baseItem(U.temporary, "temporary", U.temporaryMaterial, 1051),
			interval: [
				{
					uid: U.phase,
					intervalMs: 600,
					type: "roll-set",
					sets: guaranteedOutput(U.log).sets.map((set) => ({
						...set,
						roll: set.roll.map((roll) => ({
							...roll,
							outcome: [
								{
									type: "remove",
								},
								...roll.outcome,
							],
						})),
					})),
				},
			],
		},
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
			width: 3,
			height: 1,
			atmosphereUid: U.atmosphere,
			board: [],
		},
		{
			uid: U.room2,
			title: "room-2",
			width: 3,
			height: 1,
			atmosphereUid: U.atmosphere,
			board: [],
		},
		{
			uid: U.room3,
			title: "room-3",
			width: 3,
			height: 1,
			atmosphereUid: U.atmosphere,
			board: [],
		},
		{
			uid: U.remote,
			title: "remote",
			width: 3,
			height: 1,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
});

export const boardLocation = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});

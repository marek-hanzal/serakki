import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

export const IntegrityUids = {
	machine: 1,
	crate: 2,
	charge: 10,
	pulse: 30,
	line: 40,
	room: 100,
	inventory: 101,
	atmosphere: 200,
	hero: 300,
	artwork: 400,
	material: 500,
} as const;
const U = IntegrityUids;
const itemFn = (uid: number, title: string) => ({
	uid,
	title,
	ui: "detail" as const,
	trigger: "open" as const,
	artwork: {
		scale: 1,
		materialUid: U.material,
	},
});
const spaceFn = (uid: number, title: string) => ({
	uid,
	title,
	width: 4,
	height: 4,
	atmosphereUid: U.atmosphere,
	board: [],
});

export const config = prepareGameConfigFn(
	GameConfigSchema.parse({
		groups: [],
		counters: [
			{
				uid: U.charge,
				title: "Charge",
			},
		],
		materials: [
			createTestMaterial(U.material, U.artwork),
		],
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
		},
		meta: {
			id: "game:integrity",
			title: "Checkpoint integrity",
			defaultSpaceSize: {
				width: 4,
				height: 4,
			},
		},
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.room,
			initialSpaceUids: [
				U.room,
			],
		},
		items: {
			[U.machine]: {
				...itemFn(U.machine, "Machine"),
				counters: [
					{
						uid: U.charge,
						initial: 9,
						min: 0,
						max: 10,
					},
				],
				interval: [
					{
						uid: U.pulse,
						intervalMs: 1000,
						type: "sequence",
						outcome: [],
					},
				],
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
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[U.crate]: itemFn(U.crate, "Crate"),
		},
		spaces: [
			{
				...spaceFn(U.room, "Room"),
				mask: [
					{
						x: 1,
						y: 1,
					},
				],
			},
			spaceFn(U.inventory, "Inventory"),
		],
	}),
);

/** Live roles 1..7 fill the cursor exactly; every mutation starts from this admitted save. */
export const createCheckpointFn = (): CheckpointSchema.Type => ({
	sequence: 9,
	identityCursor: 7,
	random: [
		1,
		2,
		3,
		4,
	],
	state: {
		timeOfDayMs: 0,
		entrySeen: true,
		cheats: {
			everEnabled: true,
			speedUpGameplay: false,
		},
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.room,
				activeDef: U.room,
			},
		],
		items: [
			{
				id: 2,
				revision: 3,
				itemHoldId: 4,
				itemUid: U.machine,
				location: {
					space: 1,
					position: {
						x: 0,
						y: 0,
					},
				},
				counters: {},
				schedule: {
					[U.pulse]: {
						remainingMs: 333,
					},
				},
			},
			{
				id: 5,
				revision: 6,
				itemUid: U.crate,
				location: {
					space: 1,
					position: {
						x: 1,
						y: 0,
					},
				},
			},
		],
		jobs: [
			{
				id: 7,
				ownerItemId: 2,
				productionUid: U.line,
				durationMs: 777,
				remainingMs: 0,
			},
		],
	},
});

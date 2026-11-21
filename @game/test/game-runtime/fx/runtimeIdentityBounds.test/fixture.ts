import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** The largest UID `IdSchema` admits; it must stay distinct from every internal u32 sentinel. */
export const maxItemUid = 0xffff_ffff;
/** A live global Space identity whose low 32 bits alias a small identity. */
export const wideSpace = 4_294_967_345;
export const homeSpace = 1;
export const ownerItemId = 2;

export const cellFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
const itemFn = (uid: number) => ({
	uid,
	title: `Item ${uid}`,
	ui: "detail" as const,
	trigger: "open" as const,
	artwork: {
		scale: 1,
		materialUid: 2,
	},
});
export const maxUidConfig = prepareGameConfigFn(
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			createTestMaterial(2, 3),
		],
		atmospheres: [
			{
				uid: 4,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		cursors: {},
		resources: {
			hero: 5,
		},
		meta: {
			id: "game:max-uid",
			title: "Maximum UID",
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: 100,
			initialSpaceUids: [
				100,
			],
		},
		items: {
			1: itemFn(1),
			[maxItemUid]: itemFn(maxItemUid),
		},
		spaces: [
			{
				uid: 100,
				title: "Room",
				width: 3,
				height: 1,
				atmosphereUid: 4,
				board: [
					{
						x: 0,
						y: 0,
						itemUid: 1,
					},
					{
						x: 1,
						y: 0,
						itemUid: maxItemUid,
					},
				],
			},
		],
	}),
);

const base = createJobTestConfig();
const { runWhile: _, ...line } = base.items[JobTestUids.forge].production!.lines[0]!;
/** The forge line starts unconditionally, so `production.start` issues only its Job identity. */
export const jobConfig = prepareGameConfigFn(
	GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[JobTestUids.forge]: {
				...base.items[JobTestUids.forge],
				production: {
					lines: [
						{
							...line,
							input: [],
						},
					],
				},
			},
		},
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
		time: 720,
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
				creatingDef: JobTestUids.home,
				activeDef: JobTestUids.home,
			},
			{
				id: wideSpace,
				ownerId: 0,
				creatingDef: JobTestUids.remote,
				activeDef: JobTestUids.remote,
			},
		],
		items: [
			{
				id: ownerItemId,
				revision: 3,
				itemUid: JobTestUids.forge,
				location: cellFn(homeSpace, 0),
			},
			{
				id: 4,
				revision: 5,
				itemUid: JobTestUids.water,
				location: cellFn(wideSpace, 1),
			},
		],
		jobs: [],
	},
});

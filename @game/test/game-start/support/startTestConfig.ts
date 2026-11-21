import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** One authored project; nested definitions and resources have independent owned UIDs. */
export const StartTestUids = {
	tree: 11,
	log: 12,
	lens: 13,
	missingItem: 14,
	start: 21,
	remote: 22,
	logs: 23,
	room2: 24,
	missingSpace: 25,
	atmosphere: 31,
	hero: 41,
	treeArtwork: 51,
	logArtwork: 52,
	lensArtwork: 53,
	treeMaterial: 61,
	logMaterial: 62,
	lensMaterial: 63,
} as const;
const U = StartTestUids;
const simpleItemFn = (
	uid: number,
	title: string,
	materialUid: number,
	conditions: Pick<ItemSchema.Type, "conditions">,
) => ({
	ui: "detail",
	trigger: "open",
	...conditions,
	uid,
	title,
	description: title,
	artwork: {
		scale: 0.8,
		materialUid,
	},
});
export const startTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.treeMaterial, U.treeArtwork, "artwork:tree"),
		createTestMaterial(U.logMaterial, U.logArtwork, "artwork:log"),
		createTestMaterial(U.lensMaterial, U.lensArtwork, "artwork:lens"),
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
		id: "game:start",
		title: "Start",
		defaultSpaceSize: {
			width: 3,
			height: 2,
		},
	},
	spaces: [
		{
			uid: U.start,
			title: "Start",
			width: 3,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [
				{
					itemUid: U.tree,
					x: 1,
					y: 1,
				},
			],
		},
		...[
			{
				uid: U.remote,
				title: "remote",
			},
			{
				uid: U.logs,
				title: "logs",
			},
			{
				uid: U.room2,
				title: "room-2",
			},
		].map(({ uid, title }) => ({
			uid,
			title,
			width: 3,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		})),
	],
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
		],
	},
	items: {
		[U.tree]: simpleItemFn(
			U.tree,
			"tree",
			U.treeMaterial,
			timeConditions({
				daytime: 1001,
				daytimeRuleSet: 1002,
				nighttime: 1003,
				nighttimeRuleSet: 1004,
			}),
		),
		[U.log]: simpleItemFn(
			U.log,
			"log",
			U.logMaterial,
			timeConditions({
				daytime: 1011,
				daytimeRuleSet: 1012,
				nighttime: 1013,
				nighttimeRuleSet: 1014,
			}),
		),
		[U.lens]: simpleItemFn(
			U.lens,
			"lens",
			U.lensMaterial,
			timeConditions({
				daytime: 1021,
				daytimeRuleSet: 1022,
				nighttime: 1023,
				nighttimeRuleSet: 1024,
			}),
		),
	},
});

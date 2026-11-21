import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

/** One placed Item keeps the lifecycle and WASM memory probes on a real world. */
const StartTestUids = {
	tree: 11,
	start: 21,
	atmosphere: 31,
	hero: 41,
	treeArtwork: 51,
	treeMaterial: 61,
} as const;
const U = StartTestUids;
export const startTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.treeMaterial, U.treeArtwork, "tree"),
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
		id: "game:start",
		title: "Web lifecycle test",
		defaultSpaceSize: {
			width: 3,
			height: 2,
		},
	},
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
		],
	},
	items: {
		[U.tree]: {
			uid: U.tree,
			title: "Tree",
			description: "Tree",
			ui: "detail",
			trigger: "open",
			artwork: {
				scale: 0.8,
				materialUid: U.treeMaterial,
			},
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
	],
});

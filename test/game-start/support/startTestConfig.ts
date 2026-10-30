import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const simpleItem = ({ id }: { id: string }) => {
	return {
		maxQueueSize: 1,
		lines: [],

		uid: id,
		progress: "default",

		title: id,
		description: id,
		artwork: {
			scale: 0.8,
			default: [
				`artwork:${id}`,
			],
		},
	} as const;
};

export const startTestConfig = GameConfigSchema.parse({
	materials: [
		"tree",
		"log",
		"lens",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:start",
		title: "Start",
		board: {
			width: 3,
			height: 2,
		},
	},
	templates: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "start",
			title: "Start",
			width: 3,
			height: 2,
			board: [
				{
					itemUid: "tree",
					x: 1,
					y: 1,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "start",
			},
		],
	},
	items: {
		tree: simpleItem({
			id: "tree",
		}),
		log: simpleItem({
			id: "log",
		}),
		lens: simpleItem({
			id: "lens",
		}),
	},
});

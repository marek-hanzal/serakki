import { constantConditions } from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const simpleItem = ({ id }: { id: string }) => {
	return {
		ui: "simple-production",
		trigger: "open",
		...constantConditions,
		uid: id,
		progress: "default",
		title: id,
		description: id,
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
		lines: [],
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
	spaces: [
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
		{
			uid: "remote",
			title: "remote",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "logs",
			title: "logs",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-2",
			title: "room-2",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "start",
		initialSpaceUids: [
			"start",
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

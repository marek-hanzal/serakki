import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

export const materialDescription = "Material definition should stay in the diagnostic snapshot.";

const materialInputFn = (itemUid: string, mode: "consume" | "reserve") => ({
	type: "materials",
	query: {
		selector: {
			type: "item",
			itemUid,
		},
		distance: "close",
	},
	quantity: {
		min: 1,
		max: 1,
	},
	mode,
});

export const lineStatusTestConfig = GameConfigSchema.parse({
	...editorTestConfig,
	templates: (editorTestConfig.templates ?? []).map((template) => ({
		...template,
		board: [
			...template.board,
			{
				itemUid: "stone",
				x: 1,
				y: 0,
			},
			{
				itemUid: "wood",
				x: 0,
				y: 1,
			},
		],
	})),
	items: {
		...editorTestConfig.items,
		water: {
			...editorTestConfig.items.water,
			maxQueueSize: 2,
			lines: [
				{
					uid: "line:build",
					title: "Build",
					default: true,
					runtimeMs: 2_000,
					input: [
						materialInputFn("stone", "consume"),
						materialInputFn("wood", "reserve"),
					],
					rules: [],
				},
				{
					uid: "line:other",
					title: "Other work",
					runtimeMs: 1_000,
					input: [],
					rules: [],
				},
			],
		},
		stone: {
			...editorTestConfig.items.water,
			uid: "stone",
			title: "Stone",
			description: materialDescription,
		},
		wood: {
			...editorTestConfig.items.water,
			uid: "wood",
			title: "Wood",
		},
	},
});

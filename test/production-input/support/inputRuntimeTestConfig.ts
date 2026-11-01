import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = ({ id }: { id: string }) => {
	return {
		uid: id,

		title: id,
		description: id,
		ui: "production" as const,
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
	} as const;
};

export const inputRuntimeTestConfig = GameConfigSchema.parse({
	materials: [
		"workshop",
		"water",
		"stone",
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
		id: "game:input-runtime",
		title: "Input runtime",
		board: {
			width: 5,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		workshop: {
			...constantConditions,
			...baseItem({
				id: "workshop",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:workshop:build",
					title: "Build",
					description: "Build something.",
					input: [
						{
							type: "materials",
							query: {
								distance: "far" as const,
								selector: {
									type: "item",
									itemUid: "water",
								},
							},
							quantity: {
								min: 3,
								max: 3,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:workshop:build",
						lineUid: "line:workshop:build",
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		water: {
			...constantConditions,
			...baseItem({
				id: "water",
			}),
			lines: [],
		},
		stone: {
			...constantConditions,
			...baseItem({
				id: "stone",
			}),
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-2",
			title: "room-2",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-4",
			title: "room-4",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "room-7",
			title: "room-7",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

export const workshopLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
};

export const sourceLocation = (x: number) => {
	return {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	};
};

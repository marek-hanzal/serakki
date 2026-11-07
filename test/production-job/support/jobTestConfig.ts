import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";

import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";

/** Resource inventory for repository tests that save the shared job fixture's Items. */
export const jobTestResources = [
	{
		uid: "hero",
		type: "image" as const,
		bytes: createTestAvifBytes(),
	},
	...[
		"forge",
		"water",
		"tool",
	].map((uid) => ({
		uid: `artwork:${uid}`,
		type: "artwork" as const,
		bytes: createTestAvifBytes(),
	})),
];

const baseItem = ({ id }: { id: string }) => ({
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
});

export const createJobTestConfig = (maxQueueSize = 2, runtimeMs = 1_000) =>
	GameConfigSchema.parse({
		materials: [
			"forge",
			"water",
			"tool",
		].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					frames: [],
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
			id: `game:job:${maxQueueSize}`,
			title: "Job test",
			defaultSpaceSize: {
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
			forge: {
				...timeConditions,
				...baseItem({
					id: "forge",
				}),
				conditions: [
					...timeConditions.conditions,
					{
						uid: "condition:tool",
						title: "Tool nearby",
						root: {
							type: "range",
							min: 1,
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: "tool",
								},
							},
						},
					},
				],

				production: {
					maxQueueSize,
					lines: [
						{
							uid: "line:forge:run",
							title: "Run",
							description: "Run the forge.",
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
									quantity: 3,
								},
							],
							available: "condition:tool",
							runtimeMs: {
								base: runtimeMs,
							},
							ui: "default",
						},
					],
				},
			},
			water: {
				...timeConditions,
				...baseItem({
					id: "water",
				}),
			},
			tool: {
				...timeConditions,
				...baseItem({
					id: "tool",
				}),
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
				uid: "initial",
				title: "initial",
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
				uid: "room-7",
				title: "room-7",
				width: 5,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});

export const prepareJobLineFx = Effect.fn("prepareJobLineFx")(function* () {
	const owner = yield* spawnItemFx({
		id: "runtime:forge",
		itemUid: "forge",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	for (let index = 0; index < 6; index += 1) {
		yield* spawnItemFx({
			id: index === 0 ? "runtime:water" : `runtime:water:${index}`,
			itemUid: "water",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 1 + (index % 3),
					y: Math.floor(index / 3),
				},
			},
		});
	}
	for (let index = 0; index < 2; index += 1) {
		yield* spawnItemFx({
			id: index === 0 ? "runtime:tool" : `runtime:tool:${index}`,
			itemUid: "tool",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: index === 0 ? 4 : 0,
					y: 1,
				},
			},
		});
	}

	return owner;
});

import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";

import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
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
			id: `game:job:${maxQueueSize}`,
			title: "Job test",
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
			forge: {
				...constantConditions,
				...baseItem({
					id: "forge",
				}),
				lines: [
					{
						...constantLineConditions,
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
								quantity: {
									min: 3,
									max: 3,
								},
								mode: "consume",
							},
							{
								type: "materials",
								query: {
									distance: "far" as const,
									selector: {
										type: "item",
										itemUid: "tool",
									},
								},
								quantity: {
									min: 1,
									max: 1,
								},
								mode: "reserve",
							},
						],
					},
				],
				production: {
					maxQueueSize,
					lines: [
						{
							uid: "line:forge:run",
							lineUid: "line:forge:run",
							runtimeMs: runtimeMs,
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
			tool: {
				...constantConditions,
				...baseItem({
					id: "tool",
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
		const water = yield* spawnItemFx({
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
		if (index < 3)
			yield* bufferInputMaterialForTestFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				inputIndex: 0,
				sourceItemId: water.id,
				sourceItemRevision: water.revision,
			});
	}
	for (let index = 0; index < 2; index += 1) {
		const tool = yield* spawnItemFx({
			id: index === 0 ? "runtime:tool" : `runtime:tool:${index}`,
			itemUid: "tool",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 2,
					y: 0,
				},
			},
		});
		if (index === 0)
			yield* bufferInputMaterialForTestFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				inputIndex: 1,
				sourceItemId: tool.id,
				sourceItemRevision: tool.revision,
			});
	}

	return owner;
});

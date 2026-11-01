import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";

const itemFn = (uid: string) => ({
	ui: "simple-production",
	trigger: "open",
	...constantConditions,
	uid,
	progress: "default",
	title: uid,
	description: uid,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${uid}`,
	},
	lines: [],
});

export const inventoryTestConfigFn = () =>
	GameConfigSchema.parse({
		materials: [
			"token",
			"warehouse",
			"upgrade",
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
			id: "inventory-test",
			title: "Inventory",
			board: {
				width: 6,
				height: 1,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "room",
				title: "Room",
				width: 2,
				height: 1,
				board: [
					{
						itemUid: "token",
						x: 0,
						y: 0,
					},
				],
			},
			{
				uid: "home",
				title: "home",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-7",
				title: "room-7",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "initial",
				title: "initial",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "uninitialized",
				title: "uninitialized",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "empty",
				title: "empty",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-9",
				title: "room-9",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
		items: {
			token: itemFn("token"),
			warehouse: {
				...constantConditions,
				...itemFn("warehouse"),
				merge: [
					{
						action: "space",
						space: {
							type: "inventory",
							spaceUid: "room",
						},
						effect: "keep",
					},
				],
				lines: [
					{
						...constantLineConditions,
						uid: "enter",
						title: "Enter",
						description: "Enter",
						input: [],
						outcome: [
							{
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "space",
												space: {
													type: "inventory",
													spaceUid: "room",
												},
												...constantOutcomeConditions,
											},
										],
									},
								],
							},
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "enter",
							lineUid: "enter",
							runtimeMs: 0,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			upgrade: {
				...constantConditions,
				...itemFn("upgrade"),
				merge: [
					{
						action: "consume",
						target: {
							type: "item",
							itemUid: "warehouse",
						},
						effect: "replace",
						result: "warehouse",
					},
				],
			},
		},
	});

export const inventoryStateFn = (
	items = [
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
		{
			id: "second",
			itemUid: "warehouse",
			x: 1,
		},
		{
			id: "cargo",
			itemUid: "token",
			x: 2,
		},
	],
) =>
	StateSchema.parse({
		cheats: {
			enabled: true,
			everEnabled: true,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items: items.map(({ id, itemUid, x }) => ({
			id,
			itemUid,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x,
					y: 0,
				},
			},
		})),
		jobs: [],
		jobQueue: [],
	});

export const enterInventoryFx = (ownerItemId: string) =>
	Effect.gen(function* () {
		yield* enqueueDefaultLineFx({
			ownerItemId,
		});
		yield* runTickRuntimeByFx({
			elapsedMs: 100,
		});
		return yield* readRuntimeFx();
	});

export const mergeInventoryItemsFx = (sourceItemId: string, targetItemId: string) =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		const source = runtime.items.find((item) => item.id === sourceItemId)!;
		const target = runtime.items.find((item) => item.id === targetItemId)!;
		return yield* mergeItemsFx({
			sourceItemId,
			targetItemId,
			sourceRevision: source.revision,
			targetRevision: target.revision,
		});
	});

export const removeInventoryItemFx = (itemId: string) =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		const item = runtime.items.find((candidate) => candidate.id === itemId)!;
		yield* removeCheatItemFx({
			itemId,
			revision: item.revision,
		});
		return yield* readRuntimeFx();
	});

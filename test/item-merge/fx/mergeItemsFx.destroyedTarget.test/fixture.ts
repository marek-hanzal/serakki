import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
const move = OutcomeTableSchema.parse([
	{
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
				outcome: [
					{
						type: "move",
						distance: "close",
						...constantOutcomeConditions,
					},
				],
			},
		],
	},
]);
const base = createMergeTestConfig({
	board: {
		width: 2,
		height: 1,
	},
	rule: {
		target: {
			type: "item",
			itemUid: "target",
		},
		action: "consume",
		effect: "keep",
	},
});
const table = (space: unknown) =>
	OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "space",
							space,
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	]);
export const config = GameConfigSchema.parse({
	...base,
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	spaces: [
		...base.spaces.filter(
			(space) =>
				![
					"home",
					"room",
				].includes(space.uid),
		),
		{
			atmosphereUid: "atmosphere:default",
			uid: "home",
			title: "Home",
			width: 2,
			height: 1,
			board: [],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "room",
			title: "Room",
			width: 3,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: "target",
				},
				{
					x: 2,
					y: 0,
					itemUid: "result",
				},
			],
		},
	],
	items: {
		...base.items,
		source: {
			...constantConditions,
			...base.items.source,
			lines: [
				LineSchema.parse({
					...constantLineConditions,
					uid: "open",
					title: "Open",
					input: [],
					outcome: table({
						type: "inventory",
						spaceUid: "room",
					}),
				}),
				LineSchema.parse({
					...constantLineConditions,
					uid: "wander",
					title: "Wander",
					input: [],
					outcome: move,
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "open",
						lineUid: "open",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "wander",
						lineUid: "wander",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		result: {
			...constantConditions,
			...base.items.result,
			lines: [
				LineSchema.parse({
					...constantLineConditions,
					uid: "home",
					title: "Home",
					input: [],
					outcome: table({
						type: "space",
						spaceUid: "home",
					}),
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "home",
						lineUid: "home",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		blocker: {
			...constantConditions,
			...base.items.blocker,
			merge: [
				{
					action: "space",
					space: "previous",
					effect: "keep",
				},
			],
		},
	},
});
export const prepareFx = Effect.fn("prepareSelfInventoryFx")(function* (
	config: GameConfigSchema.Type,
) {
	expect(
		(yield* validateGameConfigFx({
			config,
			provenance: {
				items: {},
			},
		})).filter((d) => d.severity === "error"),
	).toEqual([]);
	yield* spawnItemFx({
		id: "moving",
		itemUid: "source",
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
	yield* spawnItemFx({
		id: "portal",
		itemUid: "blocker",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 1,
				y: 0,
			},
		},
	});
	// The player enters the source's Inventory and returns through its ordinary exit.
	yield* enqueueLineFx({
		ownerItemId: "moving",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "open",
		}),
	});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const inside = yield* readRuntimeFx();
	const exit = inside.items.find((item) => item.item.uid === "result")!;
	yield* enqueueLineFx({
		ownerItemId: exit.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "home",
		}),
	});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const outside = yield* readRuntimeFx();
	expect(outside.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	expect(outside.previousSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "moving",
		}),
	);
	// Receiver-owned Previous Space transport takes the box into its own room.
	const source = outside.items.find((item) => item.id === "moving")!;
	const portal = outside.items.find((item) => item.id === "portal")!;
	yield* mergeItemsFx({
		sourceItemId: source.id,
		sourceRevision: source.revision,
		targetItemId: portal.id,
		targetRevision: portal.revision,
	});
	yield* enqueueLineFx({
		ownerItemId: "moving",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "wander",
		}),
	});
	const runtime = yield* readRuntimeFx();
	yield* assertRuntimeFx({
		runtime,
	});
	expect(runtime.items.find((item) => item.id === "moving")!.location).toEqual({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "moving",
		}),
		position: {
			x: 1,
			y: 0,
		},
	});
	return fromRuntimeFn({
		runtime,
	});
});

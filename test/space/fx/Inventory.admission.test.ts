import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { enqueueDefaultLineFx } from "~/line-execution/fx/enqueueDefaultLineFx";

it("room destruction during first material admission discards later allocations and terminates the producer start", () => {
	const config = inventoryTestConfigFn();
	config.items.token!.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "consume-buffers",
			title: "Consume",
			description: "Consume",
			input: [
				{
					type: "materials",
					mode: "consume",
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid: "upgrade",
						},
					},
					quantity: {
						min: 2,
						max: 2,
					},
				},
			],
		}),
	];
	config.items.token!.production = {
		maxQueueSize: config.items.token!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "consume-buffers",
				lineUid: "consume-buffers",
				runtimeMs: 100,
				default: true,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	config.items.upgrade!.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "stash",
			title: "Stash",
			description: "Stash",
			input: [
				{
					type: "materials",
					mode: "consume",
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid: "warehouse",
						},
					},
					quantity: {
						min: 1,
						max: 1,
					},
				},
			],
		}),
	];
	config.items.upgrade!.production = {
		maxQueueSize: config.items.upgrade!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "stash",
				lineUid: "stash",
				runtimeMs: 100,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	const state = inventoryStateFn([]);
	state.currentSpace = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "container",
	});
	state.previousSpace = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "container",
		})]: "room",
	};
	state.items = [
		{
			id: "producer",
			itemUid: "token",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "container",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: "first-material",
			itemUid: "upgrade",
			location: {
				scope: "input",
				ownerItemId: "producer",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "consume-buffers",
				}),
				inputIndex: 0,
			},
		},
		{
			id: "second-material",
			itemUid: "upgrade",
			location: {
				scope: "input",
				ownerItemId: "producer",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "consume-buffers",
				}),
				inputIndex: 0,
			},
		},
		{
			id: "container",
			itemUid: "warehouse",
			inventories: {
				room: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "container",
				}),
			},
			location: {
				scope: "input",
				ownerItemId: "first-material",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "stash",
				}),
				inputIndex: 0,
			},
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enqueueDefaultLineFx({
				ownerItemId: "producer",
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const settled = yield* readRuntimeFx();
			yield* runTickRuntimeByFx({
				elapsedMs: 1000,
			});
			return {
				settled,
				later: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.settled.items).toEqual([]);
	expect(result.settled.jobs).toEqual([]);
	expect(result.settled.jobQueue).toEqual([]);
	expect(result.settled.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	});
	expect(result.settled.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	expect(result.settled.previousSpace).not.toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "container",
		}),
	);
	expect(result.later.items).toEqual([]);
});

import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import {
	inventoryStateFn,
	inventoryTestConfigFn,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { LineSchema } from "~/production-line/schema/LineSchema";

const materialLineFn = (uid: string, itemUid: string) =>
	LineSchema.parse({
		uid,
		title: uid,
		description: uid,
		input: [
			{
				type: "materials",
				mode: "consume",
				query: {
					distance: "far",
					selector: {
						type: "item",
						itemUid,
					},
				},
				quantity: 1,
			},
		],
	});

export const returningInventoryConfigFn = (expires = false) => {
	const config = inventoryTestConfigFn();
	config.items.token!.lines = [];
	config.items.token!.production = {
		maxQueueSize: config.items.token!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "work",
				line: materialLineFn("work", "upgrade"),
				runtimeMs: 1000,
				default: false,
				ui: "default",
			},
		],
	};
	config.items.upgrade!.lines = [];
	config.items.upgrade!.production = {
		maxQueueSize: config.items.upgrade!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "hold",
				line: materialLineFn("hold", "token"),
				runtimeMs: 1000,
				default: false,
				ui: "default",
			},
		],
	};
	if (expires) {
		config.items.warehouse!.lines.push(
			LineSchema.parse({
				uid: "remove",
				title: "Remove",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "remove",
										},
									],
								},
							],
						},
					],
				},
			}),
		);
		config.items.warehouse!.lifetime = {
			durationMs: 100,
			lines: [
				{
					line: LineSchema.parse({
						uid: "remove",
						title: "Remove",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
												},
											],
										},
									],
								},
							],
						},
					}),
					weight: 1,
				},
			],
		};
	}
	return config;
};

export const returningInventoryStateFn = () => {
	const state = inventoryStateFn([
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
		{
			id: "producer",
			itemUid: "token",
			x: 1,
		},
		{
			id: "material",
			itemUid: "upgrade",
			x: 2,
		},
	]);
	const material = state.items.find(({ id }) => id === "material")!;
	material.interactionSequence = 4;
	material.inventories = {
		room: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "material",
		}),
	};
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "material",
		})]: "room",
		[readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "buffered-child",
		})]: "room",
	};
	state.defaultProductionByOwnerItemId = {
		material: "hold",
	};
	state.items.push(
		{
			id: "buffered-child",
			itemUid: "token",
			location: {
				scope: "input",
				ownerItemId: "material",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "hold",
				}),
				inputIndex: 0,
			},
			inventories: {
				room: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "buffered-child",
				}),
			},
		},
		{
			id: "room-content",
			itemUid: "token",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "material",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: "nested-content",
			itemUid: "token",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "buffered-child",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	);
	return state;
};

export const prepareReturningInventoryMaterialFx = Effect.gen(function* () {
	yield* enqueueLineFx({
		ownerItemId: "producer",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "work",
		}),
	});
	yield* autofillLineInputFx({
		ownerItemId: "producer",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "work",
		}),
		inputIndex: 0,
	});
	yield* applyReceiveInventoryItemsFx("producer", "first");
	yield* clearItemJobQueueFx({
		ownerItemId: "producer",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "work",
		}),
	});
	return yield* readRuntimeFx();
});

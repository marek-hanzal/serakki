import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import {
	inventoryStateFn,
	inventoryTestConfigFn,
	mergeInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { LineSchema } from "~/production-line/schema/LineSchema";

const materialLineFn = (uid: string, itemUid: string) =>
	LineSchema.parse({
		...constantLineConditions,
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
				quantity: {
					min: 1,
					max: 1,
				},
			},
		],
	});

export const returningInventoryConfigFn = (expires = false) => {
	const config = inventoryTestConfigFn();
	config.items.token!.lines = [
		materialLineFn("work", "upgrade"),
	];
	config.items.token!.production = {
		maxQueueSize: config.items.token!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "work",
				lineUid: "work",
				runtimeMs: 1000,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	config.items.upgrade!.lines = [
		materialLineFn("hold", "token"),
	];
	config.items.upgrade!.production = {
		maxQueueSize: config.items.upgrade!.production?.maxQueueSize ?? 1,
		lines: [
			{
				uid: "hold",
				lineUid: "hold",
				runtimeMs: 1000,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	config.items.upgrade!.units = {
		amount: 5,
		lines: [],
	};
	if (expires) {
		config.items.warehouse!.lines.push(
			LineSchema.parse({
				...constantLineConditions,
				uid: "remove",
				title: "Remove",
				input: [],
				outcome: [
					{
						...constantOutcomeConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "remove",
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				],
			}),
		);
		config.items.warehouse!.lifetime = {
			durationMs: 100,
			lines: [
				{
					lineUid: "remove",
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
	material.remainingUnits = 3;
	material.mergeSequence = 4;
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
	yield* mergeInventoryItemsFx("producer", "first");
	yield* clearItemJobQueueFx({
		ownerItemId: "producer",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "work",
		}),
	});
	return yield* readRuntimeFx();
});

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import {
	inventoryStateFn,
	inventoryTestConfigFn,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

export const returningInventoryConfigFn = (expires = false) => {
	const config = inventoryTestConfigFn();
	config.items.upgrade!.production = {
		maxQueueSize: 1,
		lines: [
			{
				uid: "hold",
				title: "Hold",
				input: [],
				runtimeMs: 1000,
				ui: "default",
			},
		],
	};
	if (expires)
		config.items.warehouse!.interval = [
			...(config.items.warehouse!.interval ?? []).filter((timer) => timer.uid !== "phase"),
			{
				uid: "phase",
				type: "sequence",
				intervalMs: 100,
				outcome: [
					{
						type: "remove",
					},
				],
			},
		];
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
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "material",
	});
	const nested = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "child",
	});
	state.items[2]!.interactionSequence = 4;
	state.items[2]!.inventories = {
		room,
	};
	state.defaultProductionByOwnerItemId = {
		material: "hold",
	};
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[room]: "room",
		[nested]: "room",
	};
	state.items.push(
		{
			id: "child",
			itemUid: "token",
			inventories: {
				room: nested,
			},
			location: {
				scope: "board",
				space: room,
				position: {
					x: 1,
					y: 0,
				},
			},
		},
		{
			id: "room-content",
			itemUid: "token",
			location: {
				scope: "board",
				space: room,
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
				space: nested,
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
	yield* applyReceiveInventoryItemsFx("producer", "first");
	return yield* readRuntimeFx();
});

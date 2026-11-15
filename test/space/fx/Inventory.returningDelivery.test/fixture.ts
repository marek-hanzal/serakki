import { Effect } from "effect";
import {
	inventoryStateFn,
	inventoryTestConfigFn,
	InventoryTestUids as U,
	applyReceiveInventoryItemsFx,
} from "~test/space/support/inventoryTestConfig";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

export const ReturningInventoryTestUids = {
	hold: 301,
	phase: 302,
} as const;
export const returningInventoryConfigFn = (expires = false) => {
	const config = inventoryTestConfigFn();
	config.items[U.upgrade]!.production = {
		lines: [
			{
				uid: ReturningInventoryTestUids.hold,
				title: "Hold",
				description: "Hold",
				input: [],
				outcome: {
					type: "sequence",
					outcome: [],
				},
				runtimeMs: 1000,
				ui: "default",
				runWhile: undefined,
			},
		],
	};
	if (expires)
		config.items[U.warehouse]!.interval = [
			...(config.items[U.warehouse]!.interval ?? []).filter(
				(timer) => timer.uid !== ReturningInventoryTestUids.phase,
			),
			{
				uid: ReturningInventoryTestUids.phase,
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
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 0,
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.token,
			x: 1,
		},
		{
			id: 6,
			revision: 7,
			itemUid: U.upgrade,
			x: 2,
		},
	]);
	const material = state.items[2]!;
	const room = 8;
	const nested = 9;
	state.spaces.push(
		{
			id: room,
			ownerId: material.id,
			creatingDef: U.room,
			activeDef: U.room,
		},
		{
			id: nested,
			ownerId: 10,
			creatingDef: U.room,
			activeDef: U.room,
		},
	);
	state.items.push(
		{
			id: 10,
			revision: 11,
			itemUid: U.token,
			location: {
				space: room,
				position: {
					x: 1,
					y: 0,
				},
			},
		},
		{
			id: 12,
			revision: 13,
			itemUid: U.token,
			location: {
				space: room,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: 14,
			revision: 15,
			itemUid: U.token,
			location: {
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

export const prepareReturningInventoryMaterialFx = (ownerItemId: number, producerItemId: number) =>
	Effect.gen(function* () {
		yield* applyReceiveInventoryItemsFx(producerItemId, ownerItemId);
		return yield* readRuntimeFx();
	});

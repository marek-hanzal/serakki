import { inventoryStateFn, inventoryTestConfigFn } from "~test/space/support/inventoryTestConfig";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

export const createSelfConsumingInventoryFn = ({
	reserve,
	durationMs,
}: {
	reserve: boolean;
	durationMs: number;
}) => {
	const config = inventoryTestConfigFn();
	const executionUid = readItemLineUseUidFn({
		type: "production",
		uid: "consume-container",
	});
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "container",
	});
	const home = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	config.items.token!.production = {
		maxQueueSize: 1,
		defaultLineUid: "consume-container",
		lines: [
			{
				uid: "consume-container",
				title: "Consume",
				input: [
					{
						type: "materials",
						mode: "consume",
						query: {
							distance: "any",
							selector: {
								type: "item",
								itemUid: "warehouse",
							},
						},
						quantity: 1,
					},
					...(reserve
						? [
								{
									type: "materials" as const,
									mode: "reserve" as const,
									query: {
										distance: "any" as const,
										selector: {
											type: "item" as const,
											itemUid: "upgrade",
										},
									},
									quantity: 1,
								},
							]
						: []),
				],
				runtimeMs: {
					base: durationMs,
				},
				ui: "default",
			},
		],
	};
	const state = inventoryStateFn([]);
	state.spaceUidByInstance[room] = "room";
	state.currentSpace = room;
	state.items = [
		{
			id: "container",
			itemUid: "warehouse",
			inventories: {
				room,
			},
			location: {
				scope: "input",
				ownerItemId: "producer",
				executionUid,
				inputIndex: 0,
			},
		},
		{
			id: "producer",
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
		...(reserve
			? [
					{
						id: "tool",
						itemUid: "upgrade",
						location: {
							scope: "input" as const,
							ownerItemId: "producer",
							executionUid,
							inputIndex: 1,
						},
					},
				]
			: []),
	];
	state.jobQueue = [
		{
			id: "queued",
			ownerItemId: "producer",
			executionUid,
			materialSelected: true,
		},
	];
	return {
		config,
		state,
		room,
		home,
	};
};

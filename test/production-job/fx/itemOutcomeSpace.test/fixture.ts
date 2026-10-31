import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { LineSchema } from "~/production-line/schema/LineSchema";

export const fixtureFn = () => {
	const config = inventoryTestConfigFn();
	config.spaces![0]!.width = 3;
	config.items.warehouse!.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "produce",
			default: true,
			title: "Produce",
			description: "Produce",
			runtimeMs: 0,
			input: [],

			outcome: [
				{
					rules: [],
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "item",
									itemUid: "upgrade",
									quantity: {
										min: 1,
										max: 1,
									},
									rules: [],
								},
								{
									type: "item",
									itemUid: "token",
									spaceUid: "room",
									quantity: {
										min: 2,
										max: 2,
									},
									rules: [],
								},
							],
						},
					],
				},
			],
		}),
	];
	const state = inventoryStateFn([
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
	]);
	state.spaceUidByInstance = {
		...state.spaceUidByInstance,
		[readSpaceInstanceIdFn({
			spaceUid: "room",
		})]: "room",
	};
	for (const x of [
		0,
		2,
	])
		state.items.push({
			id: `blocker:${x}`,
			itemUid: "upgrade",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
				}),
				position: {
					x,
					y: 0,
				},
			},
		});
	return {
		config,
		state,
	};
};

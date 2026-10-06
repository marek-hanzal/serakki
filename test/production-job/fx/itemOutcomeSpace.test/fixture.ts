import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { LineSchema } from "~/production-line/schema/LineSchema";

export const fixtureFn = () => {
	const config = inventoryTestConfigFn();
	config.templates![0]!.width = 3;
	config.items.warehouse!.lines = [
		LineSchema.parse({
			uid: "produce",
			default: true,
			title: "Produce",
			description: "Produce",
			runtimeMs: 0,
			input: [],
			rules: [],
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
									space: 7,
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
	state.templateUidBySpace = {
		7: "room",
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
				space: 7,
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

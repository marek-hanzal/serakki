import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

export const createStaticCounterConfigFn = () => {
	const base = createInteractionTestConfig({
		rule: {
			uid: "contact",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
		},
	});
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: "energy",
				title: "Energy",
			},
		],
		items: {
			...base.items,
			source: {
				...base.items.source,
				counters: [
					{
						uid: "energy",
						min: 0,
						max: 10,
						initial: 8,
					},
				],
				production: {
					lines: [
						{
							uid: "charge",
							title: "Charge",
							input: [],
							runtimeMs: 0,
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: "energy",
										delta: 100,
									},
									{
										type: "counter",
										counterUid: "energy",
										delta: -3,
									},
								],
							},
						},
					],
				},
			},
			target: {
				...base.items.target,
				counters: [
					{
						uid: "energy",
						min: -5,
						max: 4,
						initial: 0,
					},
				],
			},
		},
	});
};

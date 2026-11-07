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
		items: {
			...base.items,
			source: {
				...base.items.source,
				counters: [
					{
						uid: "energy",
						title: "Energy",
						min: 0,
						max: 10,
						initial: 8,
					},
				],
				production: {
					maxQueueSize: 1,
					defaultLineUid: "charge",
					lines: [
						{
							uid: "charge",
							title: "Charge",
							input: [],
							runtimeMs: {
								base: 0,
							},
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: "energy",
										delta: 100,
										target: {
											type: "self",
										},
									},
									{
										type: "counter",
										counterUid: "energy",
										delta: -3,
										target: {
											type: "self",
										},
									},
									{
										type: "counter",
										counterUid: "energy",
										delta: 8,
										target: {
											type: "query",
											itemUid: "target",
											distance: "far",
										},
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
						title: "Energy",
						min: -5,
						max: 4,
						initial: 0,
					},
				],
			},
		},
	});
};

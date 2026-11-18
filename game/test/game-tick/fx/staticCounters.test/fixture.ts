import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";

export const StaticCounterTestUids = {
	contact: 501,
	energy: 502,
	charge: 503,
} as const;
const C = StaticCounterTestUids;
export const createStaticCounterConfigFn = () => {
	const base = createInteractionTestConfig({
		rule: {
			uid: C.contact,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
		},
	});
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: C.energy,
				title: "Energy",
			},
		],
		items: {
			...base.items,
			[U.source]: {
				...base.items[U.source],
				counters: [
					{
						uid: C.energy,
						min: 0,
						max: 10,
						initial: 8,
					},
				],
				production: {
					lines: [
						{
							uid: C.charge,
							title: "Charge",
							input: [],
							runtimeMs: 0,
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: C.energy,
										delta: 100,
									},
									{
										type: "counter",
										counterUid: C.energy,
										delta: -3,
									},
								],
							},
						},
					],
				},
			},
			[U.target]: {
				...base.items[U.target],
				counters: [
					{
						uid: C.energy,
						min: -5,
						max: 4,
						initial: 0,
					},
				],
			},
		},
	});
};

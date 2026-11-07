import type { InputSchema } from "~/production-input/schema/InputSchema";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig } from "../clockSchedule.test/fixture";

export const costs: InputSchema.Type[] = [
	{
		type: "materials",
		query: {
			selector: {
				type: "item",
				itemUid: "permit",
			},
			distance: "far",
		},
		quantity: 1,
	},
	{
		type: "materials",
		query: {
			selector: {
				type: "item",
				itemUid: "result",
			},
			distance: "far",
		},
		quantity: 1,
	},
	{
		type: "counter",
		target: {
			type: "self",
		},
		counterUid: "fuel",
		cost: 1,
	},
];
export const configFn = () =>
	createClockConfig({
		production: undefined,
		counters: [
			{
				uid: "fuel",
				title: "Fuel",
				initial: 2,
				min: 0,
				max: 5,
			},
		],
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					{
						...createLine({
							uid: "paid",
							input: costs,
							outcome: createOutput([
								{
									itemUid: "expired",
								},
							]),
						}),
						weight: 1,
					},
				],
			},
		],
	});

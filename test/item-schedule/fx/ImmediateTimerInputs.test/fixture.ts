import type { InputSchema } from "~/production-input/schema/InputSchema";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { createClockConfig } from "../clockSchedule.test/fixture";

export const costs: InputSchema.Type[] = [
	{
		type: "materials",
		mode: "consume",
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
		mode: "reserve",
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
export const configFn = (type: "interval" | "lifetime" = "interval") =>
	createClockConfig({
		production: undefined,
		counters: [
			{
				uid: "fuel",
				title: "Fuel",
				initial: 2,
				min: {
					base: 0,
				},
				max: {
					base: 5,
				},
			},
		],
		interval:
			type === "interval"
				? {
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
					}
				: undefined,
		lifetime:
			type === "lifetime"
				? {
						durationMs: 100,
						lines: [
							{
								...createLine({
									uid: "paid:lifetime:2",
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
					}
				: undefined,
	});

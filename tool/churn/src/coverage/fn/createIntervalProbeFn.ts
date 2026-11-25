import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";

const pulseFn = (uid: number, intervalMs: number, ...outcome: z.input<typeof OutcomeSchema>[]) => ({
	uid,
	intervalMs,
	type: "sequence" as const,
	outcome,
});

/** A bake retires two due owners before trying to fit its complete output on their Board. */
export const createIntervalProbeFn = () => {
	const counter = {
		uid: Uids.intervalCounter,
		initial: 0,
		min: 0,
	};
	const count = {
		type: "counter" as const,
		counterUid: Uids.intervalCounter,
		delta: 1,
	};
	const fuel = {
		type: "item" as const,
		itemUid: Uids.intervalFuel,
	};
	return [
		{
			...itemFn(Uids.intervalKiln, "Kiln that cools after firing"),
			counters: [
				counter,
			],
			interval: [
				pulseFn(
					Uids.intervalBake,
					SimulationStepMs,
					{
						type: "move",
						target: fuel,
					},
					{
						type: "item",
						subject: "item",
						itemUid: Uids.finished,
						quantity: {
							min: 2,
							max: 2,
						},
						placement: "drop",
					},
				),
				pulseFn(Uids.intervalKilnTail, SimulationStepMs, count),
			],
			interactions: [
				{
					uid: Uids.intervalContact,
					on: "apply",
					selector: fuel,
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "replace",
								itemUid: Uids.intervalSpentKiln,
							},
						],
					},
					receiver: {
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
						],
					},
				},
			],
		},
		{
			...itemFn(Uids.intervalFuel, "Pulsing fuel"),
			counters: [
				counter,
			],
			interval: [
				pulseFn(Uids.intervalFuelPulse, SimulationStepMs, count),
			],
		},
		{
			...itemFn(Uids.intervalCrate, "Crate that expires after the first bake"),
			interval: [
				pulseFn(Uids.intervalCrateExpiry, SimulationStepMs, {
					type: "remove",
				}),
			],
		},
		{
			...itemFn(Uids.intervalSpentKiln, "Cooling kiln"),
			counters: [
				counter,
			],
			interval: [
				pulseFn(Uids.intervalSpentPulse, SimulationStepMs, count),
				pulseFn(Uids.intervalSpentLater, 150, {
					...count,
					delta: 10,
				}),
			],
		},
	] satisfies z.input<ItemSchema>[];
};

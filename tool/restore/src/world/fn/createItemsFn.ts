import type { z } from "zod";
import { GameClock } from "~/game-time/constant/GameClock";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Timing } from "../constant/Timing";
import { Uids } from "../constant/Uids";

const itemFn = (uid: number, title: string) => ({
	uid,
	title,
	ui: "detail" as const,
	trigger: "open" as const,
	artwork: {
		materialUid: Uids.material,
		scale: 1,
	},
});

/** The Dispatcher waits for a free sink while Worker intervals exercise the saved RNG stream. */
export const createItemsFn = () => {
	const worker = {
		...itemFn(Uids.worker, "Worker"),
		ui: "production",
		counters: [
			{
				uid: Uids.workCounter,
				initial: 0,
				min: -64,
				max: 64,
			},
		],
		interval: [
			{
				uid: Uids.pulse,
				intervalMs: Timing.pulseTicks * SimulationStepMs,
				type: "roll-set",
				sets: [
					{
						type: "sequence",
						weight: 3,
						outcome: [
							{
								type: "counter",
								counterUid: Uids.workCounter,
								delta: 1,
							},
						],
					},
					{
						type: "sequence",
						weight: 1,
						outcome: [
							{
								type: "counter",
								counterUid: Uids.workCounter,
								delta: -1,
							},
						],
					},
				],
			},
		],
		production: {
			lines: [
				{
					uid: Uids.work,
					title: "Finish shift",
					runtimeMs: Timing.jobTicks * SimulationStepMs,
					input: [],
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: Uids.workCounter,
								delta: 10,
							},
						],
					},
				},
			],
		},
	} satisfies z.input<ItemSchema>;
	const dispatcher = {
		...itemFn(Uids.dispatcher, "Dispatcher"),
		ui: "production",
		interval: [
			{
				uid: Uids.light,
				intervalMs: SimulationStepMs,
				type: "sequence",
				outcome: [
					{
						type: "atmosphere",
						atmosphereUid: Uids.dusk,
						durationMs: Timing.transitionTicks * GameClock.MsPerStep,
					},
				],
			},
		],
		production: {
			lines: [
				{
					uid: Uids.ship,
					title: "Ship parcel",
					runtimeMs: SimulationStepMs,
					input: [],
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "item",
								itemUid: Uids.parcel,
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
								destination: {
									type: "space",
									spaceUid: Uids.sink,
								},
							},
						],
					},
				},
			],
		},
	} satisfies z.input<ItemSchema>;
	return {
		[Uids.worker]: worker,
		[Uids.dispatcher]: dispatcher,
		[Uids.plug]: itemFn(Uids.plug, "Occupied dock"),
		[Uids.parcel]: itemFn(Uids.parcel, "Parcel"),
	};
};

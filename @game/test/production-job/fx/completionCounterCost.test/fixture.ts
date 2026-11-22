import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const CounterCompletionTestUids = {
	energy: 201,
	startEnergy: 202,
	work: 203,
	workHours: 204,
} as const;
const C = CounterCompletionTestUids;
export const createCounterCompletionConfigFn = () => {
	const base = createJobTestConfig();
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: C.energy,
				title: "Energy",
			},
		],
		meta: {
			...base.meta,
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 1,
		})),
		items: {
			...base.items,
			[U.forge]: {
				...base.items[U.forge],
				counters: [
					{
						uid: C.energy,
						initial: 1,
						min: 0,
						max: 5,
					},
				],
				conditions: [
					{
						uid: C.startEnergy,
						title: "Enough energy",
						root: {
							type: "counter",
							counterUid: C.energy,
							min: 1,
						},
					},
					{
						uid: C.workHours,
						title: "Work hours",
						root: {
							type: "time",
							min: 36_000_000,
							max: 54_000_000,
						},
					},
				],
				production: {
					lines: [
						{
							uid: C.work,
							title: "Work",
							available: C.startEnergy,
							runWhile: C.workHours,
							input: [],
							runtimeMs: 200,
							ui: "default",
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: C.energy,
										delta: -1,
									},
									{
										type: "item",
										subject: "item",
										itemUid: U.tool,
										placement: "drop",
										quantity: {
											min: 1,
											max: 1,
										},
									},
								],
							},
						},
					],
				},
			},
		},
		groups: [],
	});
};

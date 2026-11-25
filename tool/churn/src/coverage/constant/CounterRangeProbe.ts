import type { z } from "zod";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { Uids } from "../../world/constant/Uids";

type Bounds = Pick<
	z.input<typeof CounterRuleSchema>,
	"min" | "max" | "minInclusive" | "maxInclusive"
>;
type Result = "minimumRejects" | "allows" | "maximumRejects";
type Gate = {
	readonly title: string;
	readonly bounds: Bounds;
	readonly late: Result;
	readonly midnight: Result;
};

const exactZero: Gate = {
	title: "Only zero passes both bounds",
	bounds: {
		min: 0,
		max: 0,
	},
	late: "minimumRejects",
	midnight: "allows",
};

const additional: readonly Gate[] = [
	{
		title: "An open minimum rejects equality",
		bounds: {
			min: -1,
			minInclusive: false,
		},
		late: "minimumRejects",
		midnight: "allows",
	},
	{
		title: "An open minimum rejects values below it",
		bounds: {
			min: 0,
			minInclusive: false,
		},
		late: "minimumRejects",
		midnight: "minimumRejects",
	},
	{
		title: "A closed maximum accepts values below it and at equality",
		bounds: {
			max: 0,
		},
		late: "allows",
		midnight: "allows",
	},
	{
		title: "An open maximum rejects equality",
		bounds: {
			max: 0,
			maxInclusive: false,
		},
		late: "allows",
		midnight: "maximumRejects",
	},
	{
		title: "An open maximum rejects values above it",
		bounds: {
			max: -1,
			maxInclusive: false,
		},
		late: "maximumRejects",
		midnight: "maximumRejects",
	},
	{
		title: "Both closed bounds accept exactly minus one",
		bounds: {
			min: -1,
			max: -1,
		},
		late: "allows",
		midnight: "maximumRejects",
	},
];

/** Each successful comparison credits its own Counter before the signed pulse value advances. */
export const CounterRangeProbe = {
	initial: -1,
	gates: [
		{
			...exactZero,
			conditionUid: Uids.coverageCondition,
			counterUid: Uids.coverageHits,
		},
		...additional.map((gate, index) => ({
			...gate,
			conditionUid: Uids.firstCounterRangeGate + 2 * index,
			counterUid: Uids.firstCounterRangeGate + 2 * index + 1,
		})),
	],
} as const;

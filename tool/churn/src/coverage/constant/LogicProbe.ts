import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { Uids } from "../../world/constant/Uids";

type Node = z.input<typeof ConditionSchema>["root"];
type Group = Extract<
	Node,
	{
		type: "group";
	}
>;

const groupFn = (
	index: number,
	title: string,
	operator: Group["operator"],
	children: Node[],
	not = false,
): Group => ({
	type: "group",
	uid: Uids.firstLogicGroup + index,
	title,
	operator,
	children,
	not,
});

const maskPresent = {
	type: "has-counter",
	counterUid: Uids.maskCounterOnProbe,
} as const;
const maskAbsent = {
	type: "has-counter",
	counterUid: Uids.maskCounterOnCompanion,
} as const;
const listPresent = {
	type: "has-counter",
	counterUid: Uids.listCounterOnProbe,
} as const;
const listAbsent = {
	type: "has-counter",
	counterUid: Uids.listCounterOnCompanion,
} as const;

const andDecides = [
	"and",
	"decided",
] as const;
const andContinues = [
	"and",
	"next",
] as const;
const andExhausts = [
	"and",
	"exhausted",
] as const;
const orDecides = [
	"or",
	"decided",
] as const;
const orContinues = [
	"or",
	"next",
] as const;
const orExhausts = [
	"or",
	"exhausted",
] as const;

const cases = [
	{
		title: "AND stops at its first rejection",
		root: groupFn(0, "Only the missing mask Counter is read", "and", [
			maskAbsent,
			listPresent,
		]),
		allows: false,
		visits: [
			maskAbsent.counterUid,
		],
		reductions: [
			andDecides,
		],
	},
	{
		title: "OR stops at its first acceptance",
		root: groupFn(1, "Only the present mask Counter is read", "or", [
			maskPresent,
			listAbsent,
		]),
		allows: true,
		visits: [
			maskPresent.counterUid,
		],
		reductions: [
			orDecides,
		],
	},
	{
		title: "AND resumes after a nested OR skips its last child",
		root: groupFn(2, "Both children must pass", "and", [
			groupFn(3, "The second child accepts", "or", [
				listAbsent,
				maskPresent,
				listPresent,
			]),
			{
				...maskPresent,
				not: true,
			},
		]),
		allows: false,
		visits: [
			listAbsent.counterUid,
			maskPresent.counterUid,
			maskPresent.counterUid,
		],
		reductions: [
			orContinues,
			orDecides,
			andContinues,
			andDecides,
		],
	},
	{
		title: "Negated AND accepts through a nested negated OR",
		root: groupFn(
			4,
			"Negation turns the outer AND into OR",
			"and",
			[
				maskPresent,
				groupFn(5, "The inherited NOT cancels the Rule's NOT", "or", [
					{
						...listPresent,
						not: true,
					},
					maskAbsent,
				]),
			],
			true,
		),
		allows: true,
		visits: [
			maskPresent.counterUid,
			listPresent.counterUid,
			maskAbsent.counterUid,
		],
		reductions: [
			orContinues,
			andContinues,
			andExhausts,
			orDecides,
		],
	},
	{
		title: "Negated OR rejects when a child is present",
		root: groupFn(
			6,
			"Negation turns OR into AND",
			"or",
			[
				maskAbsent,
				listPresent,
			],
			true,
		),
		allows: false,
		visits: [
			maskAbsent.counterUid,
			listPresent.counterUid,
		],
		reductions: [
			andContinues,
			andDecides,
		],
	},
	{
		title: "OR resumes after a nested AND skips its last child",
		root: groupFn(7, "Both children reject", "or", [
			groupFn(8, "The second child rejects", "and", [
				listPresent,
				maskAbsent,
				listPresent,
			]),
			listAbsent,
		]),
		allows: false,
		visits: [
			listPresent.counterUid,
			maskAbsent.counterUid,
			listAbsent.counterUid,
		],
		reductions: [
			andContinues,
			andDecides,
			orContinues,
			orExhausts,
		],
	},
	{
		title: "Single NOT accepts an absent Counter",
		root: {
			...maskAbsent,
			not: true,
		},
		allows: true,
		visits: [
			maskAbsent.counterUid,
		],
		reductions: [],
	},
	{
		title: "Single NOT rejects a present Counter",
		root: {
			...listPresent,
			not: true,
		},
		allows: false,
		visits: [
			listPresent.counterUid,
		],
		reductions: [],
	},
] as const;

/** Each gate predicts its permitted Outcome, native Counter reads and group decisions in evaluation order. */
export const LogicProbe = {
	gates: cases.map((gate, index) => ({
		...gate,
		conditionUid: Uids.firstLogicGate + 2 * index,
		counterUid: Uids.firstLogicGate + 2 * index + 1,
	})),
} as const;

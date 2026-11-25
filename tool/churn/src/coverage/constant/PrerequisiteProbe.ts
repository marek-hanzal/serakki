import type { z } from "zod";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { Uids } from "../../world/constant/Uids";

type NumericRule = z.input<typeof CounterRuleSchema> & {
	hint?: string;
};

const counterFn = (counterUid: number, hint?: string): NumericRule => ({
	type: "counter",
	counterUid,
	min: 0,
	hint,
});

const eitherFn = (groupUid: number, title: string, ...children: NumericRule[]) => ({
	type: "group" as const,
	uid: groupUid,
	title,
	operator: "or" as const,
	children,
});

const blockingHint = "Self needs the missing reserve Counter.";

const cases = [
	{
		conditionUid: Uids.firstPrerequisiteGate,
		title: "NOT cannot admit a missing numeric Counter",
		root: {
			type: "counter",
			counterUid: Uids.maskCounterOnCompanion,
			max: -1,
			not: true,
		},
		fitsMask: true,
		scanned: [
			Uids.maskCounterOnCompanion,
		],
		allows: false,
	},
	{
		conditionUid: Uids.firstPrerequisiteGate + 2,
		title: "An incomplete mask blocks OR before its present Counter passes",
		root: eitherFn(
			Uids.firstPrerequisiteGroup,
			"Only one mask bit is present",
			counterFn(Uids.maskCounterOnProbe),
			counterFn(Uids.maskCounterOnCompanion),
		),
		fitsMask: true,
		scanned: [
			Uids.maskCounterOnProbe,
			Uids.maskCounterOnCompanion,
		],
		allows: false,
	},
	{
		conditionUid: Uids.firstPrerequisiteGate + 4,
		title: "Only a missing Counter can supply a prerequisite hint",
		root: eitherFn(
			Uids.firstPrerequisiteGroup + 1,
			"A hinted miss supersedes the first unhinted miss",
			counterFn(Uids.listCounterOnProbe, "Self needs the existing list Counter."),
			counterFn(Uids.listCounterOnCompanion),
			counterFn(Uids.maskCounterOnCompanion, blockingHint),
			counterFn(Uids.holderCounter, "Later missing Counter."),
		),
		fitsMask: false,
		scanned: [
			Uids.listCounterOnProbe,
			Uids.listCounterOnCompanion,
		],
		allows: false,
		status: {
			lineUid: Uids.hintedPrerequisiteRecipe,
			witness: {
				ruleIndex: 2,
				hint: blockingHint,
			},
			scanned: [
				Uids.listCounterOnProbe,
				Uids.listCounterOnCompanion,
				Uids.maskCounterOnCompanion,
			],
		},
	},
	{
		conditionUid: Uids.firstPrerequisiteGate + 6,
		title: "A present list Counter reaches its numeric comparison",
		root: counterFn(Uids.listCounterOnProbe),
		fitsMask: false,
		scanned: [
			Uids.listCounterOnProbe,
		],
		allows: true,
	},
	{
		conditionUid: Uids.unhintedPrerequisiteCondition,
		title: "Keep the first miss when no prerequisite has a hint",
		root: eitherFn(
			Uids.unhintedPrerequisiteGroup,
			"Two missing Counters in the mask have no hints",
			counterFn(Uids.maskCounterOnCompanion),
			counterFn(Uids.holderCounter),
		),
		fitsMask: true,
		scanned: [
			Uids.maskCounterOnCompanion,
		],
		allows: false,
		status: {
			lineUid: Uids.unhintedPrerequisiteRecipe,
			witness: {
				ruleIndex: 0,
			},
			scanned: [
				Uids.maskCounterOnCompanion,
				Uids.holderCounter,
			],
		},
	},
] as const;

const status = cases.flatMap((gate) =>
	"status" in gate
		? [
				{
					conditionUid: gate.conditionUid,
					title: gate.title,
					root: gate.root,
					...gate.status,
				},
			]
		: [],
);

/** Reuses the presence fixture to distinguish missing Self state from a missing definition. */
export const PrerequisiteProbe = {
	gates: cases.map((gate) => ({
		...gate,
		counterUid: gate.conditionUid + 1,
	})),
	status,
	scans: [
		...cases,
		...status,
	].flatMap(({ scanned }) => [
		...scanned,
	]),
} as const;

import { Uids } from "../../world/constant/Uids";
import { OrHintProbe } from "./OrHintProbe";

const hasFn = (counterUid: number, hint?: string) => ({
	type: "has-counter" as const,
	counterUid,
	hint,
});

const missing = hasFn(Uids.maskCounterOnCompanion);
const present = hasFn(Uids.listCounterOnProbe);
const blockingHint = "Self needs the second Counter.";
const passingHint = "Self needs the existing Counter.";

const cases = [
	{
		title: "Find the first blocking hint",
		children: [
			missing,
			hasFn(Uids.listCounterOnProbe, passingHint),
			hasFn(Uids.listCounterOnCompanion, blockingHint),
			hasFn(Uids.maskCounterOnCompanion, "A later blocker must stay hidden."),
		],
		witness: {
			ruleIndex: 2,
			hint: blockingHint,
		},
		statusDecisions: [
			"searching",
			"searching",
			"foundHint",
		],
	},
	{
		title: "Keep the original rejection when the last hint passes",
		children: [
			missing,
			hasFn(Uids.listCounterOnProbe, passingHint),
			hasFn(Uids.listCounterOnCompanion),
		],
		witness: {
			ruleIndex: 0,
		},
		statusDecisions: [
			"searching",
			"pastLastHint",
		],
	},
	{
		title: "Stop at the rejection when there are no hints",
		children: [
			missing,
			present,
		],
		witness: {
			ruleIndex: 0,
		},
		statusDecisions: [
			"noLastHint",
		],
	},
] as const;

const andGates = cases.map(({ title, children, witness }, index) => {
	const conditionUid = Uids.firstHintGate + 4 * index;
	return {
		title,
		conditionUid,
		counterUid: conditionUid + 1,
		lineUid: conditionUid + 2,
		root: {
			type: "group" as const,
			uid: conditionUid + 3,
			title,
			operator: "and" as const,
			children: [
				...children,
			],
		},
		witness,
	};
});

const andTickReads = cases.map(({ children }) => children[0].counterUid);
const andStatusReads = cases.flatMap(({ children, statusDecisions }) =>
	children.slice(0, statusDecisions.length).map(({ counterUid }) => counterUid),
);

/** Each authored Condition guards an Interval Outcome and a recipe that exposes its explanation. */
export const HintProbe = {
	gates: [
		...andGates,
		...OrHintProbe.gates,
	],
	tickReads: [
		...andTickReads,
		...OrHintProbe.reads,
	],
	statusReads: [
		...andStatusReads,
		...OrHintProbe.reads,
	],
	and: {
		tickChecks: andTickReads.length,
		statusDecisions: cases.flatMap(({ statusDecisions }) => [
			...statusDecisions,
		]),
	},
} as const;

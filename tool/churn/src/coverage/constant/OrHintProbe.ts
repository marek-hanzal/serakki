import { Uids } from "../../world/constant/Uids";

const nestedHint = "The stored Counter must be absent.";
const hasFn = (counterUid: number, hint?: string, not = false) => ({
	type: "has-counter" as const,
	counterUid,
	hint,
	not,
});

const negatedGroup = {
	type: "group" as const,
	uid: Uids.nestedOrHintGroup,
	title: "Both present Counters fail after group negation",
	operator: "and" as const,
	not: true,
	children: [
		hasFn(Uids.listCounterOnProbe, nestedHint),
		hasFn(Uids.maskCounterOnProbe, "The mask Counter must be absent."),
	],
};

const cases = [
	{
		title: "An exhausted OR preserves the first nested blocking hint",
		children: [
			hasFn(Uids.maskCounterOnCompanion),
			negatedGroup,
			hasFn(Uids.listCounterOnCompanion, "A later root alternative also blocks."),
		],
		witness: {
			ruleSetUid: Uids.nestedOrHintGroup,
			ruleIndex: 0,
			hint: nestedHint,
		},
		reads: [
			Uids.maskCounterOnCompanion,
			Uids.listCounterOnProbe,
			Uids.maskCounterOnProbe,
			Uids.listCounterOnCompanion,
		],
		decisions: [
			"next",
			"next",
			"exhausted",
			"next",
			"exhausted",
		],
	},
	{
		title: "A later acceptance clears the blockers and skips the last branch",
		children: [
			hasFn(Uids.listCounterOnCompanion, "The neighboring Counter is missing."),
			hasFn(Uids.maskCounterOnProbe),
			hasFn(Uids.listCounterOnProbe, "The final alternative also blocks.", true),
		],
		witness: undefined,
		reads: [
			Uids.listCounterOnCompanion,
			Uids.maskCounterOnProbe,
		],
		decisions: [
			"next",
			"accepted",
		],
	},
] as const;

/** Tick and status traverse the same OR branches and status identifies the exact rejecting leaf. */
export const OrHintProbe = {
	gates: cases.map(({ title, children, witness }, index) => {
		const conditionUid = Uids.firstOrHintGate + 4 * index;
		return {
			title,
			conditionUid,
			counterUid: conditionUid + 1,
			lineUid: conditionUid + 2,
			root: {
				type: "group" as const,
				uid: conditionUid + 3,
				title,
				operator: "or" as const,
				children: [
					...children,
				],
			},
			witness,
		};
	}),
	reads: cases.flatMap(({ reads }) => [
		...reads,
	]),
	decisions: cases.flatMap(({ decisions }) => [
		...decisions,
	]),
} as const;

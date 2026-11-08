import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { canUseInteractionCountersFn } from "./canUseInteractionCountersFn";

export namespace readInteractionCounterIssuesFn {
	export interface Issue {
		readonly path: readonly (string | number)[];
		readonly message: string;
	}
}

/** Rejects forbidden uses, never unrelated or dormant Condition definitions. */
export const readInteractionCounterIssuesFn = ({
	conditions,
	interactions,
}: {
	readonly conditions: readonly ConditionSchema.Type[];
	readonly interactions?: readonly InteractionSchema.Type[];
}): readonly readInteractionCounterIssuesFn.Issue[] => {
	const counterConditions = new Set(
		conditions
			.filter(({ root }) =>
				readConditionNodesFn(root).some(({ node }) => node.type === "counter"),
			)
			.map(({ uid }) => uid),
	);
	const issues: readInteractionCounterIssuesFn.Issue[] = [];
	const checkGateFn = (available: string | undefined, path: readonly (string | number)[]) => {
		if (available !== undefined && counterConditions.has(available))
			issues.push({
				path: [
					...path,
					"available",
				],
				message:
					"A Condition reading counterparty Counters requires an explicit Item selector.",
			});
	};
	for (const { interaction, branch, outcome: plan, path } of readInteractionOutcomeEntriesFn({
		interactions,
	})) {
		if (
			canUseInteractionCountersFn({
				interaction,
				branch,
			})
		)
			continue;
		checkGateFn(plan.available, path);
		for (const [setIndex, set] of readOutcomeSetsFn(plan).entries()) {
			const setPath = [
				...path,
				...readOutcomeSetSourceFn(plan, setIndex),
			];
			if (plan.type === "roll-set") checkGateFn(set.available, setPath);
			for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries()) {
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					const outcomePath = [
						...setPath,
						...readOutcomeRollSourceFn(set, rollIndex),
						"outcome",
						outcomeIndex,
					];
					checkGateFn(outcome.available, outcomePath);
					if (outcome.type === "counter")
						issues.push({
							path: [
								...outcomePath,
								"counterUid",
							],
							message:
								"A counterparty Counter Outcome requires an explicit Item selector.",
						});
				}
			}
		}
	}
	return issues;
};

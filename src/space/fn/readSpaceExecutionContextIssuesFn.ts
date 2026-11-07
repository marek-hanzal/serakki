import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readSpaceOutcomeEntriesFn } from "~/space/fn/readSpaceOutcomeEntriesFn";
import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

export namespace readSpaceExecutionContextIssuesFn {
	/** SpaceSchema calls this refinement; its input names the leaf capabilities without a schema cycle. */
	export interface Props extends Pick<ConditionDefinitions, "conditions"> {
		readonly interval?: readonly IntervalSchema.Type[];
		readonly reactions?: readonly ReactionSchema.Type[];
	}

	export interface Issue {
		readonly path: Array<string | number>;
		readonly message: string;
		readonly reason: "unsupported-rule" | "unsupported-outcome";
	}
}

/** Space authoring and engine validation share the same subject/context restrictions. */
export const readSpaceExecutionContextIssuesFn = (
	definition: readSpaceExecutionContextIssuesFn.Props,
): readonly readSpaceExecutionContextIssuesFn.Issue[] => {
	const issues: readSpaceExecutionContextIssuesFn.Issue[] = [];
	const addFn = (
		path: Array<string | number>,
		message: string,
		reason: readSpaceExecutionContextIssuesFn.Issue["reason"],
	) => {
		issues.push({
			path,
			message,
			reason,
		});
	};
	for (const [conditionIndex, condition] of definition.conditions.entries())
		for (const { node: rule, path: nodePath } of readConditionNodesFn(condition.root)) {
			const issue = match(rule)
				.with(
					{
						type: "in-space",
					},
					() =>
						"In Space is unavailable in Space-owned logic; its active definition already determines the execution context.",
				)
				.with(
					{
						type: "counter",
					},
					() => "Counter Rules require a Self Item. Space Conditions have no Self.",
				)
				.otherwise(() => undefined);
			if (issue !== undefined)
				addFn(
					[
						"conditions",
						conditionIndex,
						...nodePath,
					],
					issue,
					"unsupported-rule",
				);
		}

	for (const { outcome: plan, path } of readSpaceOutcomeEntriesFn(definition))
		for (const [setIndex, set] of readOutcomeSetsFn(plan).entries())
			for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries())
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					const unsupported = match(outcome)
						.with(
							{
								type: P.union("move", "remove", "replace"),
							},
							{
								type: "item",
								subject: "self",
							},
							{
								type: "item",
								destination: {
									type: "inventory",
								},
							},
							{
								type: "counter",
								target: {
									type: "self",
								},
							},
							{
								type: "order",
								target: {
									type: "self",
								},
							},
							{
								type: "space",
								space: {
									type: "inventory",
								},
							},
							() => true,
						)
						.otherwise(() => false);
					if (unsupported)
						addFn(
							[
								...path,
								...readOutcomeSetSourceFn(plan, setIndex),
								...readOutcomeRollSourceFn(set, rollIndex),
								"outcome",
								outcomeIndex,
							],
							"This Outcome requires an Item subject or Inventory owner; a Space supplies neither.",
							"unsupported-outcome",
						);
				}
	return issues;
};

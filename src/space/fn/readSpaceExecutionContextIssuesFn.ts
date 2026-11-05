import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { match, P } from "ts-pattern";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export namespace readSpaceExecutionContextIssuesFn {
	export interface Props {
		readonly conditions: readonly ConditionSchema.Type[];
		readonly lines: readonly LineSchema.Type[];
	}
	export interface Issue {
		readonly path: Array<string | number>;
		readonly message: string;
		readonly reason: "unsupported-rule" | "unsupported-input" | "unsupported-outcome";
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
		for (const [setIndex, set] of condition.ruleSets.entries())
			for (const [ruleIndex, rule] of set.rules.entries()) {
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
							target: {
								type: "self",
							},
						},
						() => "Space Conditions have no Self Item; Self Counters are unavailable.",
					)
					.otherwise(() => undefined);
				if (issue !== undefined)
					addFn(
						[
							"conditions",
							conditionIndex,
							"ruleSets",
							setIndex,
							"rules",
							ruleIndex,
						],
						issue,
						"unsupported-rule",
					);
			}
	for (const [lineIndex, line] of definition.lines.entries()) {
		for (const [inputIndex, input] of line.input.entries())
			if (
				match(input)
					.with(
						{
							type: "counter",
							target: {
								type: "self",
							},
						},
						() => true,
					)
					.otherwise(() => false)
			)
				addFn(
					[
						"lines",
						lineIndex,
						"input",
						inputIndex,
						"target",
					],
					"Space inputs require a query Counter target; Space has no Self Item.",
					"unsupported-input",
				);
		for (const [setIndex, set] of readOutcomeSetsFn(line.outcome).entries())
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
								"lines",
								lineIndex,
								"outcome",
								...readOutcomeSetSourceFn(line.outcome, setIndex),
								...readOutcomeRollSourceFn(set, rollIndex),
								"outcome",
								outcomeIndex,
							],
							"This Outcome requires an Item subject or Inventory owner; a Space supplies neither.",
							"unsupported-outcome",
						);
				}
	}
	return issues;
};

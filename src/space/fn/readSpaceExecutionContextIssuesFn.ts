import { match, P } from "ts-pattern";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export namespace readSpaceExecutionContextIssuesFn {
	export interface Props {
		readonly ruleSets: readonly RuleSetSchema.Type[];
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
	for (const [setIndex, set] of definition.ruleSets.entries())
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
						type: "in-stack",
					},
					{
						type: "counter",
						target: {
							type: "self",
						},
					},
					() =>
						"Space Conditions have no Self Item; in-stack and Self Counters are unavailable.",
				)
				.otherwise(() => undefined);
			if (issue !== undefined)
				addFn(
					[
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
		for (const [setIndex, set] of (line.outcome ?? []).entries())
			for (const [rollIndex, roll] of set.roll.entries())
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					const unsupported = match(outcome)
						.with(
							{
								type: P.union("move", "remove", "replace", "stack", "restore"),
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
								setIndex,
								"roll",
								rollIndex,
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

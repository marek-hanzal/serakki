import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import { match } from "ts-pattern";

export namespace readSpaceConditionIssuesFn {
	export interface Issue {
		readonly path: Array<string | number>;
		readonly message: string;
	}
}

/** A Space's authored Conditions have no Self Item or runtime executor. */
export const readSpaceConditionIssuesFn = (
	definition: Pick<ConditionDefinitions, "conditions">,
): readonly readSpaceConditionIssuesFn.Issue[] => {
	const issues: readSpaceConditionIssuesFn.Issue[] = [];
	for (const [index, condition] of definition.conditions.entries())
		for (const { node: rule, path } of readConditionNodesFn(condition.root)) {
			const message = match(rule)
				.with(
					{
						type: "in-space",
					},
					() => "In Space is unavailable in Space-owned Conditions.",
				)
				.with(
					{
						type: "counter",
					},
					() => "Counter Rules require a Self Item. Space Conditions have no Self.",
				)
				.otherwise(() => undefined);
			if (message !== undefined)
				issues.push({
					path: [
						"conditions",
						index,
						...path,
					],
					message,
				});
		}
	return issues;
};

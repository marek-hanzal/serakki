import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readItemDefaultLineConflictsFn } from "~/game-config-validation/fn/readItemDefaultLineConflictsFn";
import { readTemplateReferenceIssuesFn } from "./readTemplateReferenceIssuesFn";

export namespace readItemAuthoringIssuesFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
}

/** Checks project-relative authoring constraints on an already canonical Item. */
// biome-ignore-start lint/complexity/noExcessiveCognitiveComplexity: Independent line, template, merge, and input checks append field-local issues in form order.
export const readItemAuthoringIssuesFn = (
	item: ItemSchema.Type,
	config: GameConfigSchema.Type,
): readItemAuthoringIssuesFn.Issue[] => {
	const issues: readItemAuthoringIssuesFn.Issue[] = [];
	for (const conflict of readItemDefaultLineConflictsFn(item.uid, item))
		issues.push({
			path: conflict.path.slice(2),
			message: conflict.message,
		});
	const otherLineUids = new Set(
		Object.values(config.items)
			.filter((owner) => owner.uid !== item.uid)
			.flatMap((owner) => owner.lines.map((line) => line.uid)),
	);
	for (const [index, line] of item.lines.entries())
		if (otherLineUids.has(line.uid))
			issues.push({
				path: [
					"lines",
					index,
					"uid",
				],
				message: "Line UID is already owned by another item.",
			});
	for (const issue of readTemplateReferenceIssuesFn(item, config.templates))
		issues.push({
			path: issue.path,
			message: `template ${issue.templateUid} does not exist. Select an existing template.`,
		});
	for (const [mergeIndex, merge] of (item.merge ?? []).entries()) {
		if (merge.action === "spend" && item.units === undefined)
			issues.push({
				path: [
					"merge",
					mergeIndex,
					"action",
				],
				message: "Enable Units on this item before selecting Spend.",
			});
		if (merge.effect !== "spend") continue;
		const target =
			merge.action === "space" || merge.target.itemUid === item.uid
				? item
				: config.items[merge.target.itemUid];
		if (target === undefined || target.units !== undefined) continue;
		issues.push({
			path: [
				"merge",
				mergeIndex,
				"effect",
			],
			message: "Selected target must have Units enabled before choosing Spend.",
		});
	}
	for (const [lineIndex, line] of item.lines.entries())
		for (const [inputIndex, input] of line.input.entries()) {
			if (input.type !== "units") continue;
			if (input.units.from === "self") {
				if (item.units === undefined)
					issues.push({
						path: [
							"lines",
							lineIndex,
							"input",
							inputIndex,
							"units",
							"from",
						],
						message: "Enable Units on this item before selecting Self.",
					});
				continue;
			}
			if (input.units.from !== "target") continue;
			const target =
				input.query.selector.itemUid === item.uid
					? item
					: config.items[input.query.selector.itemUid];
			if (target === undefined || target.units !== undefined) continue;
			issues.push({
				path: [
					"lines",
					lineIndex,
					"input",
					inputIndex,
					"query",
					"selector",
					"itemUid",
				],
				message: "Selected target must have Units enabled.",
			});
		}
	return issues;
};
// biome-ignore-end lint/complexity/noExcessiveCognitiveComplexity: Form issue collection ends here.

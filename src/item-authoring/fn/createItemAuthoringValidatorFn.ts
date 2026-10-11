import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readItemDefaultLineConflictsFn } from "~/game-config-validation/fn/readItemDefaultLineConflictsFn";
import { readTemplateReferenceIssuesFn } from "./readTemplateReferenceIssuesFn";
import { readItemOutcomePositionIssuesFn } from "~/game-config-validation/fn/readItemOutcomePositionIssuesFn";

export namespace createItemAuthoringValidatorFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
}

/** Prepares project-relative checks for one published config, shared by forms and writes. */
// biome-ignore-start lint/complexity/noExcessiveCognitiveComplexity: Independent line, template, merge, and input checks append field-local issues in form order.
export const createItemAuthoringValidatorFn = (config: GameConfig) => {
	const lineOwners = new Map<IdSchema.Type, Set<IdSchema.Type>>();
	for (const owner of config.itemById.values())
		for (const line of owner.lines) {
			const owners = lineOwners.get(line.uid) ?? new Set<IdSchema.Type>();
			owners.add(owner.uid);
			lineOwners.set(line.uid, owners);
		}
	return (item: ItemSchema.Type): createItemAuthoringValidatorFn.Issue[] => {
		const issues: createItemAuthoringValidatorFn.Issue[] = [];
		issues.push(...readItemOutcomePositionIssuesFn(item, config));
		for (const conflict of readItemDefaultLineConflictsFn(item.uid, item))
			issues.push({
				path: conflict.path.slice(2),
				message: conflict.message,
			});
		for (const [index, line] of item.lines.entries()) {
			const owners = lineOwners.get(line.uid);
			if (owners !== undefined && (owners.size > 1 || !owners.has(item.uid)))
				issues.push({
					path: [
						"lines",
						index,
						"uid",
					],
					message: "Line UID is already owned by another item.",
				});
		}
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
					: config.itemById.get(merge.target.itemUid);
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
						: config.itemById.get(input.query.selector.itemUid);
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
};
// biome-ignore-end lint/complexity/noExcessiveCognitiveComplexity: Form issue collection ends here.

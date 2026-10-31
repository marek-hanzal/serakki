import type { IdSchema } from "~/game-value/schema/IdSchema";
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readItemDefaultProductionConflictsFn } from "~/game-config-validation/fn/readItemDefaultProductionConflictsFn";
import { readSpaceReferenceIssuesFn } from "./readSpaceReferenceIssuesFn";
import { readItemOutcomePositionIssuesFn } from "~/game-config-validation/fn/readItemOutcomePositionIssuesFn";

export namespace createItemAuthoringValidatorFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
}

/** Prepares project-relative checks for one published config, shared by forms and writes. */
// biome-ignore-start lint/complexity/noExcessiveCognitiveComplexity: Independent line, space, merge, and input checks append field-local issues in form order.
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
		for (const conflict of readItemDefaultProductionConflictsFn(item.uid, item))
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
		const lineUids = new Set(item.lines.map(({ uid }) => uid));
		const lineReferences = [
			...(item.production?.lines ?? []).map((production, index) => ({
				uid: production.lineUid,
				path: [
					"production",
					"lines",
					index,
					"lineUid",
				],
			})),
			...(
				[
					"interval",
					"lifetime",
					"units",
				] as const
			).flatMap((kind) =>
				(item[kind]?.lines ?? []).map(({ lineUid }, index) => ({
					uid: lineUid,
					path: [
						kind,
						"lines",
						index,
						"lineUid",
					],
				})),
			),
		];
		for (const reference of lineReferences)
			if (!lineUids.has(reference.uid))
				issues.push({
					path: reference.path,
					message: "Select a Line defined on this Item.",
				});
		for (const issue of readSpaceReferenceIssuesFn(item, config.spaces))
			issues.push({
				path: issue.path,
				message: `space ${issue.spaceUid} does not exist. Select an existing space.`,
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
			const target = match(merge)
				.with(
					{
						action: "space",
					},
					() => item,
				)
				.otherwise(({ target }) =>
					target.itemUid === item.uid ? item : config.itemById.get(target.itemUid),
				);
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
				match(input)
					.with(
						{
							type: "units",
							units: {
								from: "self",
							},
						},
						() => {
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
						},
					)
					.with(
						{
							type: "units",
							units: {
								from: "target",
							},
						},
						({ query }) => {
							const target =
								query.selector.itemUid === item.uid
									? item
									: config.itemById.get(query.selector.itemUid);
							if (target === undefined || target.units !== undefined) return;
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
						},
					)
					.otherwise(() => {});
			}
		return issues;
	};
};
// biome-ignore-end lint/complexity/noExcessiveCognitiveComplexity: Form issue collection ends here.

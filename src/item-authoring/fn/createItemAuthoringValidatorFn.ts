import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import { readItemOutcomeEntriesFn } from "~/game-config-validation/fn/readItemOutcomeEntriesFn";
import { readOutcomePositionIssuesFn } from "~/game-config-validation/fn/readOutcomePositionIssuesFn";
import { isMatching, match, P } from "ts-pattern";

export namespace createItemAuthoringValidatorFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
}

/** Prepares project-relative checks for one published config, shared by forms and writes. */
export const createItemAuthoringValidatorFn = (
	config: GameConfig,
	referenceBaseline: GameConfig = config,
) => {
	const provenance = {
		itemSourceById: new Map<string, string>(),
	};
	const priorReferenceIssues = new Set(
		validateConfigReferencesFn({
			config: referenceBaseline,
			provenance,
		}).map((issue) =>
			JSON.stringify([
				issue.path,
				issue.message,
			]),
		),
	);
	const lineOwners = new Map<IdSchema.Type, Set<IdSchema.Type>>();
	for (const owner of config.itemById.values())
		for (const { line } of readItemLineEntriesFn({
			itemUid: owner.uid,
			item: owner,
		})) {
			const owners = lineOwners.get(line.uid) ?? new Set<IdSchema.Type>();
			owners.add(
				JSON.stringify([
					"item",
					owner.uid,
				]),
			);
			lineOwners.set(line.uid, owners);
		}
	for (const space of config.spaces)
		for (const { line } of readSpaceLineEntriesFn(space)) {
			const owners = lineOwners.get(line.uid) ?? new Set<IdSchema.Type>();
			owners.add(
				JSON.stringify([
					"space",
					space.uid,
				]),
			);
			lineOwners.set(line.uid, owners);
		}
	return (item: ItemSchema.Type): createItemAuthoringValidatorFn.Issue[] => {
		const issues: createItemAuthoringValidatorFn.Issue[] = [];
		const entries = readItemLineEntriesFn({
			itemUid: item.uid,
			item,
		}).map(({ line, path }) => ({
			line,
			path: path.slice(2),
		}));
		for (const { outcome, path } of readItemOutcomeEntriesFn({
			itemUid: item.uid,
			item,
		}))
			issues.push(
				...readOutcomePositionIssuesFn({
					outcome,
					path: path.slice(2),
					config,
				}),
			);
		for (const { line, path } of entries) {
			const owners = lineOwners.get(line.uid);
			if (
				owners !== undefined &&
				(owners.size > 1 ||
					!owners.has(
						JSON.stringify([
							"item",
							item.uid,
						]),
					))
			)
				issues.push({
					path: [
						...path,
						"uid",
					],
					message: "Line UID is already owned by another Item or Space.",
				});
		}
		const itemById = new Map(config.itemById);
		itemById.set(item.uid, item);
		for (const issue of validateConfigReferencesFn({
			config: {
				...config,
				itemById,
			},
			provenance,
		})) {
			// Resource admission has its own owner; this form policy follows authored mechanics.
			if (
				!isMatching(
					[
						"items",
						P.string,
						P.union(
							"conditions",
							"counters",
							"reactions",
							"production",
							"interval",
							"lifetime",
							"interactions",
						),
						...P.array(),
					],
					issue.path,
				) &&
				!isMatching(
					[
						"items",
						P.string,
						"artwork",
						"alternatives",
						P.number,
						"conditionUid",
					],
					issue.path,
				) &&
				!isMatching(
					P.union(
						[
							"spaces",
							P.number,
							"reactions",
							P.number,
							"lines",
							P.number,
							...P.array(),
						],
						[
							"spaces",
							P.number,
							P.union("interval", "lifetime"),
							"lines",
							P.number,
							...P.array(),
						],
						[
							"spaces",
							P.number,
							P.union("interval", "lifetime"),
							"outcome",
							P.number,
							...P.array(),
						],
					),
					issue.path,
				) &&
				!isMatching(
					{
						reference: "counter",
						path: [
							"spaces",
							P.number,
							"conditions",
							...P.array(),
						],
					},
					issue,
				)
			)
				continue;
			if (issue.path[0] === "items" && issue.path[1] === item.uid) {
				issues.push({
					path: issue.path.slice(2),
					message: issue.message,
				});
			} else if (
				!priorReferenceIssues.has(
					JSON.stringify([
						issue.path,
						issue.message,
					]),
				)
			) {
				// A removed definition can invalidate another Item or Space's exact target namespace.
				issues.push({
					path: [
						match(issue)
							.with(
								{
									reference: "group",
								},
								() => "groups",
							)

							.with(
								{
									reference: "production",
								},
								() => "production",
							)
							.otherwise(() => "counters"),
					],
					message: `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`,
				});
			}
		}
		return issues;
	};
};

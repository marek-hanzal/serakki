import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { validateLineContextsFn } from "~studio/game-config-validation/fn/validateLineContextsFn";
import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";
import { readItemOutcomeEntriesFn } from "~studio/game-config-validation/fn/readItemOutcomeEntriesFn";
import { readOutcomePositionIssuesFn } from "~studio/game-config-validation/fn/readOutcomePositionIssuesFn";
import { isMatching, match, P } from "ts-pattern";

export namespace createItemAuthoringValidatorFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
	/** Checks one parsed Item against the config the validator was prepared for. */
	export type Validate = (item: ItemSchema.Type) => Issue[];
}

/** Prepares project-relative checks for one published config, shared by forms and writes. */
export const createItemAuthoringValidatorFn = (
	config: GameConfig,
	referenceBaseline: GameConfig = config,
): createItemAuthoringValidatorFn.Validate => {
	const provenance = {
		itemSourceById: new Map<IdSchema.Type, string>(),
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
			owners.add(owner.uid);
			lineOwners.set(line.uid, owners);
		}

	return (item) => {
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
			if (owners !== undefined && (owners.size > 1 || !owners.has(item.uid)))
				issues.push({
					path: [
						...path,
						"uid",
					],
					message: "Line UID is already owned by another Item.",
				});
		}
		for (const issue of validateLineContextsFn({
			config: {
				itemById: new Map([
					[
						item.uid,
						item,
					],
				]),
			},
			provenance,
		}))
			issues.push({
				path: issue.path.slice(2),
				message: issue.message,
			});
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
			const mechanicReference = isMatching(
				P.union(
					[
						"items",
						P.string,
						P.union("conditions", "counters", "production", "interval", "interactions"),
						...P.array(),
					],
					[
						"items",
						P.string,
						"artwork",
						"alternatives",
						P.number,
						"conditionUid",
					],
				),
				issue.path,
			);
			if (!mechanicReference) continue;
			if (
				isMatching({
					0: "items",
					1: String(item.uid),
				})(issue.path)
			) {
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
				// A removed definition can invalidate another Item's exact target namespace.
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

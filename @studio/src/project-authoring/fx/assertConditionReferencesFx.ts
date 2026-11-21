import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { validateLineContextsFn } from "~studio/game-config-validation/fn/validateLineContextsFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

/** Core authoring writes reject dangling references and incompatible Line contexts. */
export const assertConditionReferencesFx = Effect.fn("assertConditionReferencesFx")(function* (
	config: GameConfig,
	operation: ProjectRepositoryOperation,
) {
	const provenance = {
		itemSourceById: new Map<number, string>(),
	};
	const references = validateConfigReferencesFn({
		config,
		provenance,
	}).filter((issue) =>
		match(issue)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					path: [
						...P.array(),
						"target",
						"itemUid",
					],
				},
				() => true,
			)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					path: [
						...P.array(),
						"target",
						"selector",
						"itemUid",
					],
				},
				{
					code: P.union(DiagnosticCodeEnumSchema.enum.ConfigMissingReference),
					reference: P.union(
						DiagnosticRecordEntityEnumSchema.enum.Condition,
						DiagnosticRecordEntityEnumSchema.enum.RuleSet,
						DiagnosticRecordEntityEnumSchema.enum.Line,
						DiagnosticRecordEntityEnumSchema.enum.Production,
						DiagnosticRecordEntityEnumSchema.enum.Counter,
						DiagnosticRecordEntityEnumSchema.enum.Group,
						DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
					),
				},
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					path: [
						"items",
						P.string,
						...P.array(),
						"target",
						"query",
						"selector",
						"itemUid",
					],
				},
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					path: [
						"items",
						P.string,
						"conditions",
						P.number,
						"root",
						...P.array(),
					],
				},
				() => true,
			)
			.otherwise(() => false),
	);
	const diagnostics = [
		...references,
		...validateLineContextsFn({
			config,
			provenance,
		}),
	];
	const first = diagnostics[0];
	if (first === undefined) return;
	return yield* Effect.fail(
		new ProjectRepositoryError({
			operation,
			message: `${formatDiagnosticPathFn(first.path)}: ${first.message}`,
			diagnostics,
		}),
	);
});

import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryOperation } from "~/project-authoring/type/ProjectRepositoryOperation";

/** Named authoring catalogs cannot publish dangling references through a core write. */
export const assertConditionReferencesFx = Effect.fn("assertConditionReferencesFx")(function* (
	config: GameConfig,
	operation: ProjectRepositoryOperation,
) {
	const diagnostics = validateConfigReferencesFn({
		config,
		provenance: {
			itemSourceById: new Map(),
		},
	}).filter((issue) =>
		match(issue)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
					issueCode: "invalid-line-context",
					path: [
						"items",
						P.string,
						P.union("interval", "lifetime"),
						"outcome",
						P.number,
						...P.array(),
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
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					path: [
						"spaces",
						P.number,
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
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					path: [
						"spaces",
						P.number,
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

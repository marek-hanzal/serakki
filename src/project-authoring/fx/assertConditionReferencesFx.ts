import { Effect } from "effect";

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
	}).filter(
		(issue) =>
			issue.code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference &&
			(issue.path[0] === "ruleSets" ||
				issue.path[0] === "conditions" ||
				issue.path[0] === "influences" ||
				issue.reference === DiagnosticRecordEntityEnumSchema.enum.Condition),
	);
	const first = diagnostics[0];
	if (first === undefined) return;
	return yield* Effect.fail(
		new ProjectRepositoryError({
			operation,
			message: `${first.path.join(".")}: ${first.message}`,
			diagnostics,
		}),
	);
});

import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryOperation } from "~/project-authoring/type/ProjectRepositoryOperation";

/** Named authoring catalogs cannot publish dangling references through a core write. */
export const assertConditionReferencesFx = Effect.fn("assertConditionReferencesFx")(function* (
	config: GameConfig,
	operation: ProjectRepositoryOperation,
) {
	if (
		config.ruleSets.length === 0 &&
		config.conditions.length === 0 &&
		config.influences.length === 0
	)
		return;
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
				issue.path[0] === "influences"),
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

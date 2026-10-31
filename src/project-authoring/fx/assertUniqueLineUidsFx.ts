import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { validateItemLineUidsFn } from "~/game-config-validation/fn/validateItemLineUidsFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~/project-authoring/type/ProjectRepositoryOperation";

/** Identity collisions cannot enter a live Studio project, even while other gameplay facts are unfinished. */
export const assertUniqueLineUidsFx = Effect.fn("assertUniqueLineUidsFx")(function* (
	config: GameConfig,
	operation: ProjectRepositoryOperation,
) {
	const diagnostics = validateItemLineUidsFn({
		config,
		provenance: {
			itemSourceById: new Map(),
		},
	}).filter(
		({ code }) =>
			code === DiagnosticCodeEnumSchema.enum.LineDuplicateUid ||
			code === DiagnosticCodeEnumSchema.enum.ProductionDuplicateUid,
	);
	if (diagnostics.length > 0)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: diagnostics.map(({ message }) => message).join("\n"),
				diagnostics,
			}),
		);
});

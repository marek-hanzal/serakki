import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { validateItemLineUidsFn } from "~studio/game-config-validation/fn/validateItemLineUidsFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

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
	}).filter(({ code }) => code === DiagnosticCodeEnumSchema.enum.LineDuplicateUid);
	if (diagnostics.length > 0)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: diagnostics.map(({ message }) => message).join("\n"),
				diagnostics,
			}),
		);
});

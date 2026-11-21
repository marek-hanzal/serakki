import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Material deletion and Item publication must preserve the exact authored reference. */
export const assertMaterialReferencesFx = Effect.fn("assertMaterialReferencesFx")(function* (
	config: GameConfig,
	operation: "create-project" | "replace-config" | "upsert-item",
) {
	for (const issue of validateConfigReferencesFn({
		config,
		provenance: {
			itemSourceById: new Map(),
		},
	})) {
		const reference = match(issue)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Material,
				},
				({ path, referenceId }) => ({
					path,
					materialUid: referenceId,
				}),
			)
			.otherwise(() => undefined);
		if (reference === undefined) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `${formatDiagnosticPathFn(reference.path)}: Material ${reference.materialUid} does not exist. Select an existing Material.`,
			}),
		);
	}
});

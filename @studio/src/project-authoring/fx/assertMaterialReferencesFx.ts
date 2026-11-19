import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";

/** Material deletion and Item publication must preserve the exact authored reference. */
export const assertMaterialReferencesFx = Effect.fn("assertMaterialReferencesFx")(function* (
	config: GameConfig,
	operation: "create-project" | "replace-config" | "upsert-item",
) {
	const materialUids = new Set(config.materials.map(({ uid }) => uid));
	for (const { materialUid, path } of readMaterialUsagesFn(config)) {
		if (materialUids.has(materialUid)) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `${formatDiagnosticPathFn(path)}: Material ${materialUid} does not exist. Select an existing Material.`,
			}),
		);
	}
});

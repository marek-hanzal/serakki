import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Material deletion and Item publication must preserve the exact authored composition. */
export const assertMaterialReferencesFx = Effect.fn("assertMaterialReferencesFx")(function* (
	config: GameConfig,
	operation: "create-project" | "replace-config" | "upsert-item",
) {
	const materialUids = new Set(config.materials.map(({ uid }) => uid));
	for (const item of config.itemById.values()) {
		for (const [index, materialUid] of item.artwork.default.entries()) {
			if (materialUids.has(materialUid)) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `items.${item.uid}.artwork.default.${index}: Material ${materialUid} does not exist. Select an existing Material.`,
				}),
			);
		}
	}
});

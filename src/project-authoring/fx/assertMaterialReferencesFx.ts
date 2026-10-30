import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Material deletion and Item publication must preserve the exact authored reference. */
export const assertMaterialReferencesFx = Effect.fn("assertMaterialReferencesFx")(function* (
	config: GameConfig,
	operation: "create-project" | "replace-config" | "upsert-item",
) {
	const materialUids = new Set(config.materials.map(({ uid }) => uid));
	for (const item of config.itemById.values()) {
		const materialUid = item.artwork.materialUid;
		if (materialUids.has(materialUid)) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `items.${item.uid}.artwork.materialUid: Material ${materialUid} does not exist. Select an existing Material.`,
			}),
		);
	}
});

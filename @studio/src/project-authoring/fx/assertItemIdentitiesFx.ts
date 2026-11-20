import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

/** An Item record key is its UID; a mismatched record cannot enter a memory project. */
export const assertItemIdentitiesFx = Effect.fn("assertMemoryProjectItemIdentitiesFx")(function* (
	config: GameConfig,
	operation: ProjectRepositoryOperation,
) {
	for (const [uid, item] of config.itemById) {
		if (uid !== item.uid)
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `Studio item record key ${JSON.stringify(uid)} differs from item UID ${JSON.stringify(item.uid)}.`,
				}),
			);
	}
});

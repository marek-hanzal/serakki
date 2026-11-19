import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Every saved Space must retain a valid environment, including after definition deletion. */
export const assertAtmosphereReferencesFx = Effect.fn("assertAtmosphereReferencesFx")(function* (
	config: GameConfig,
	operation: "create-project" | "replace-config",
) {
	const uids = new Set(config.atmospheres.map(({ uid }) => uid));
	for (const space of config.spaces ?? []) {
		if (uids.has(space.atmosphereUid)) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `Space ${space.uid}: Atmosphere ${space.atmosphereUid} does not exist. Select an existing Atmosphere.`,
			}),
		);
	}
});

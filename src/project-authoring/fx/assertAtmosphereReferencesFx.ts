import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Every saved Template must retain a valid environment, including after definition deletion. */
export const assertAtmosphereReferencesFx = Effect.fn("assertAtmosphereReferencesFx")(function* (
	config: GameConfig,
	operation: "create-project" | "replace-config",
) {
	const uids = new Set(config.atmospheres.map(({ uid }) => uid));
	for (const template of config.templates ?? []) {
		if (uids.has(template.atmosphereUid)) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `Template ${template.uid}: Atmosphere ${template.atmosphereUid} does not exist. Select an existing Atmosphere.`,
			}),
		);
	}
});

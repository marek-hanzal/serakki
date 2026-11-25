import { Effect } from "effect";
import type { GameRandomStateSchema } from "../../../../../@game/src/game-random/schema/GameRandomStateSchema";
import { openSessionFx } from "../../session/fx/openSessionFx";
import { createWorldFn } from "../fn/createWorldFn";
import type { WorldSchema } from "../schema/WorldSchema";

/** Gives the pulse workloads their native Session and the identities of their authored definitions. */
export const openWorldFx = (
	world: WorldSchema.Type,
	random: GameRandomStateSchema.Type,
	addon: string,
) =>
	Effect.gen(function* () {
		const fixture = createWorldFn(world);
		const session = yield* openSessionFx(fixture.config, random, addon);
		return {
			...session,
			fixture,
		};
	});

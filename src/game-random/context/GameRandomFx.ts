import { Context, type Effect, type Random } from "effect";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

/** The private candidate stream of one outer canonical write. */
export class GameRandomFx extends Context.Service<GameRandomFx, GameRandomFx.Service>()(
	"GameRandomFx",
) {}

export namespace GameRandomFx {
	export interface Service {
		readonly random: Random.Random;
		readonly readState: Effect.Effect<GameRandomStateSchema.Type>;
		readonly hasDrawn: Effect.Effect<boolean>;
	}
}

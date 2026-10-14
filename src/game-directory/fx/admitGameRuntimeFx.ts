import { Effect } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { GameRuntimeIncompatibleError } from "../error/GameRuntimeIncompatibleError";

/** Runtime admission is independent of game identity and location. */
export const admitGameRuntimeFx = Effect.fn("admitGameRuntimeFx")(function* (
	runtime: GameRuntimeEnumSchema.Type,
	requiredRuntime: GameRuntimeEnumSchema.Type,
) {
	if (runtime === "mini" && requiredRuntime === "game")
		return yield* Effect.fail(
			new GameRuntimeIncompatibleError({
				runtime,
				requiredRuntime,
				message: "This game requires the Game runtime and cannot run in Mini.",
			}),
		);
});

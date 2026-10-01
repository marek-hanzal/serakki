import { Effect } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { SerapackRuntimeIncompatibleError } from "~/serapack-admission/error/SerapackRuntimeIncompatibleError";

/** Runtime admission is independent of package identity, location and provenance. */
export const admitSerapackRuntimeFx = Effect.fn("admitSerapackRuntimeFx")(function* (
	runtime: GameRuntimeEnumSchema.Type,
	requiredRuntime: GameRuntimeEnumSchema.Type,
) {
	if (runtime === "mini" && requiredRuntime === "game") {
		return yield* Effect.fail(
			new SerapackRuntimeIncompatibleError({
				runtime,
				requiredRuntime,
				message: "This Serapack requires the Game runtime and cannot run in Mini.",
			}),
		);
	}
});

import { Data } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";

export class GameRuntimeIncompatibleError extends Data.TaggedError("GameRuntimeIncompatibleError")<{
	readonly runtime: GameRuntimeEnumSchema.Type;
	readonly requiredRuntime: GameRuntimeEnumSchema.Type;
	readonly message: string;
}> {}

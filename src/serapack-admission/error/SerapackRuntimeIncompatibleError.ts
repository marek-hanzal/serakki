import { Data } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";

export class SerapackRuntimeIncompatibleError extends Data.TaggedError(
	"SerapackRuntimeIncompatibleError",
)<{
	readonly runtime: GameRuntimeEnumSchema.Type;
	readonly requiredRuntime: GameRuntimeEnumSchema.Type;
	readonly message: string;
}> {}

import { Data } from "effect";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

/**
 * A package bootstrap failed because of its exact durable Current save. It is the only failure that lets
 * `discardFailedFx` clear that save directory, so restore and entry preview never raise it.
 */
export class GameSaveBootstrapError extends Data.TaggedError("GameSaveBootstrapError")<{
	readonly cause: unknown;
	readonly saveKey: GameSaveStorage.Key;
}> {}

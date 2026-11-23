import { Data } from "effect";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

/**
 * One stored save slot is missing where required, undecodable or from another gameplay major. It never
 * authorizes clearing saves; only bootstrap converts it into a `GameSaveBootstrapError`.
 */
export class GameSaveSlotError extends Data.TaggedError("GameSaveSlotError")<{
	readonly cause: unknown;
	readonly saveKey: GameSaveStorage.Key;
	readonly slot: GameSaveSlotSchema.Type;
}> {}

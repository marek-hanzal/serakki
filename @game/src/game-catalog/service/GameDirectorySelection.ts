import { Context, type Effect } from "effect";

/** Host directory picker; admission and loading belong to HTTP storage. */
export interface GameDirectorySelection {
	readonly selectImportDirectoryFx: Effect.Effect<string | null, unknown>;
}
export const GameDirectorySelection =
	Context.Service<GameDirectorySelection>("GameDirectorySelection");

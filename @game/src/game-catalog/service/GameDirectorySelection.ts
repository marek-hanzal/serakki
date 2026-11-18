import { Context, type Effect } from "effect";

/** Optional host directory picker; admission and loading belong to HTTP storage. */
export interface GameDirectorySelection {
	readonly selectImportDirectoryFx?: Effect.Effect<string | null, unknown>;
}
export const GameDirectorySelection = Context.Reference<GameDirectorySelection>(
	"GameDirectorySelection",
	{
		defaultValue: () => ({}),
	},
);

import { Context } from "effect";
import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
export interface GameBackend {
	readonly listFx: Effect.Effect<readonly GameDirectoryFileSchema.Type[], unknown>;
	readonly readFx: (
		packageId: string,
		consumerId?: string,
	) => Effect.Effect<readonly GameDirectoryStorage.InstalledFile[], unknown>;
	readonly importFx: (root: string) => Effect.Effect<GameDirectoryFileSchema.Type, unknown>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown>;
	readonly releaseResourcesFx: (
		consumerId: string,
		ids: readonly string[],
	) => Effect.Effect<void>;
}
export const GameBackend = Context.Service<GameBackend>("GameBackend");

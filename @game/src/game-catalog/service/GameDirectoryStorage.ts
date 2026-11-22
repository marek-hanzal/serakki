import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Context, type Effect } from "effect";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export namespace GameDirectoryStorage {
	export interface InstalledFile extends GameDirectoryFileSchema.Type {
		readonly resourceSessionId: string;
		readonly config: unknown;
		readonly resources: ReadonlyArray<{
			readonly uid: number;
			readonly type: ResourceTypeSchema.Type;
			readonly url: string;
		}>;
	}
}

/** Effect-native renderer capability for installed GameDirectory persistence. */
export interface GameDirectoryStorage {
	readonly listFx: Effect.Effect<ReadonlyArray<GameDirectoryFileSchema.Type>, unknown, never>;
	/** The one directory the host selected for this package; `null` when it is not registered. */
	readonly readFx: (
		packageId: string,
	) => Effect.Effect<GameDirectoryStorage.InstalledFile | null, unknown, never>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown, never>;
	readonly releaseResourcesFx: (
		sessionIds: ReadonlyArray<string>,
	) => Effect.Effect<void, unknown, never>;
	readonly importFx: (
		sourcePath: string,
	) => Effect.Effect<GameDirectoryFileSchema.Type, unknown, never>;
}

/** Required storage authority selected once by the host composition. */
export const GameDirectoryStorage = Context.Service<GameDirectoryStorage>("GameDirectoryStorage");

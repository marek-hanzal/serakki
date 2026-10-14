import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { Context, type Effect } from "effect";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export namespace GameDirectoryStorage {
	interface Identity {
		readonly packageId: string;
		readonly filename: string;
		readonly source: "bundled" | "user";
		/** Host designation of the fixed bundled default directory slot, inherited by its user override. */
		readonly isDefault?: boolean;
		readonly overridesBundled: boolean;
	}

	export interface FilesystemFile extends Identity {
		readonly contentHash: string;
		readonly title: string;
		readonly runtime: GameRuntimeEnumSchema.Type;
		readonly iconUrl?: string;
		readonly version: string;
		readonly serakki: string;
		readonly projectRevision: number;
	}

	export interface InstalledFile extends FilesystemFile {
		readonly resourceSessionId?: string;
		readonly config: unknown;
		readonly resources: ReadonlyArray<{
			readonly uid: string;
			readonly type: ResourceTypeSchema.Type;
			readonly url: string;
		}>;
	}

	export type Candidate = FilesystemFile;
	export type LoadedFile = InstalledFile;
}

/** Effect-native renderer capability for installed GameDirectory persistence. */
export interface GameDirectoryStorage {
	readonly listFx: Effect.Effect<ReadonlyArray<GameDirectoryStorage.Candidate>, unknown, never>;
	readonly readFx: (
		packageId: string,
	) => Effect.Effect<ReadonlyArray<GameDirectoryStorage.LoadedFile>, unknown, never>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown, never>;
	readonly releaseResourcesFx?: (
		sessionIds: ReadonlyArray<string>,
	) => Effect.Effect<void, unknown, never>;
	readonly selectImportFileFx?: Effect.Effect<string | null, unknown, never>;
	readonly importFx?: (
		sourcePath: string,
	) => Effect.Effect<GameDirectoryStorage.FilesystemFile, unknown, never>;
	readonly installEditorBuildFx?: (props: {
		readonly packageId: string;
		readonly expectedRevision: number;
		readonly contentHash: string;
	}) => Effect.Effect<GameDirectoryStorage.FilesystemFile, unknown, never>;
}

/** Required storage authority selected once by the host composition. */
export const GameDirectoryStorage = Context.Service<GameDirectoryStorage>("GameDirectoryStorage");

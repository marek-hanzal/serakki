import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Context, type Effect } from "effect";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export namespace GameDirectoryStorage {
	export interface Media {
		readonly filename: string;
		readonly url: string;
		readonly access: BunnyDirectoryAccessSchema.Type;
	}

	export interface InstalledFile extends GameDirectoryFileSchema.Type {
		readonly resourceSessionId?: string;
		readonly config: unknown;
		readonly resources: ReadonlyArray<{
			readonly uid: string;
			readonly type: ResourceTypeSchema.Type;
			readonly url: string;
		}>;
	}
}

/** Effect-native renderer capability for installed GameDirectory persistence. */
export interface GameDirectoryStorage {
	readonly createMediaUrlFx?: (
		media: GameDirectoryStorage.Media,
	) => Effect.Effect<MediaUrl, unknown>;
	readonly listFx: Effect.Effect<ReadonlyArray<GameDirectoryFileSchema.Type>, unknown, never>;
	readonly readFx: (
		packageId: string,
	) => Effect.Effect<ReadonlyArray<GameDirectoryStorage.InstalledFile>, unknown, never>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown, never>;
	readonly releaseResourcesFx?: (
		sessionIds: ReadonlyArray<string>,
	) => Effect.Effect<void, unknown, never>;
	readonly importFx?: (
		sourcePath: string,
	) => Effect.Effect<GameDirectoryFileSchema.Type, unknown, never>;
	readonly installEditorBuildFx?: (props: {
		readonly packageId: string;
		readonly expectedRevision: number;
		readonly contentHash: string;
	}) => Effect.Effect<GameDirectoryFileSchema.Type, unknown, never>;
}

/** Required storage authority selected once by the host composition. */
export const GameDirectoryStorage = Context.Service<GameDirectoryStorage>("GameDirectoryStorage");

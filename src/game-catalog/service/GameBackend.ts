import type { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import { Context } from "effect";
import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace GameBackend {
	/** Backend owners return admitted native content or packs trusted at publication. */
	export interface InstalledFile extends GameDirectoryStorage.InstalledFile {
		readonly config: GameConfigSchema.Type;
	}
}

export interface GameBackend {
	readonly renewResourceAccessFx?: (
		filename: string,
	) => Effect.Effect<BunnyDirectoryAccessSchema.Type, unknown>;
	readonly listFx: Effect.Effect<readonly GameDirectoryFileSchema.Type[], unknown>;
	readonly readFx: (
		packageId: string,
		consumerId?: string,
	) => Effect.Effect<readonly GameBackend.InstalledFile[], unknown>;
	readonly importFx: (root: string) => Effect.Effect<GameDirectoryFileSchema.Type, unknown>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown>;
	readonly releaseResourcesFx: (
		consumerId: string,
		ids: readonly string[],
	) => Effect.Effect<void>;
}
export const GameBackend = Context.Service<GameBackend>("GameBackend");

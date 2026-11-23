import { Context } from "effect";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace GameBackend {
	/** One admitted pack and the resource session granted to its reading consumer. */
	export interface Pack
		extends Pick<GameDirectoryStorage.InstalledFile, "resourceSessionId" | "resources"> {
		readonly config: GameConfigSchema.Type;
	}
	/** Backend owners return admitted native content. */
	export interface InstalledFile extends GameDirectoryStorage.InstalledFile {
		readonly config: GameConfigSchema.Type;
	}
}

export interface GameBackend {
	/** One entry per package: a user copy replaces its bundled directory. */
	readonly listFx: Effect.Effect<readonly GameDirectoryDescriptor.Listed[], unknown>;
	/** The user override, else the bundled directory; `null` when neither is admitted. */
	readonly readFx: (
		packageId: string,
		consumerId: string,
	) => Effect.Effect<GameBackend.InstalledFile | null, unknown>;
	/** The bundled entry practice pack; it is never a catalog entry or a playable Game. */
	readonly readTutorialFx: (consumerId: string) => Effect.Effect<GameBackend.Pack, unknown>;
	readonly importFx: (root: string) => Effect.Effect<GameDirectoryDescriptor, unknown>;
	readonly removeFx: (packageId: string) => Effect.Effect<void, unknown>;
	readonly releaseResourcesFx: (
		consumerId: string,
		ids: readonly string[],
	) => Effect.Effect<void>;
}
export const GameBackend = Context.Service<GameBackend>("GameBackend");

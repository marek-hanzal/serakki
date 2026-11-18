import { type GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { type VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import { type LoadedGameDirectoryResource } from "~/game-catalog/type/LoadedGameDirectoryResource";
export interface LoadedGameDirectory {
	readonly descriptor: GameDirectoryDescriptor;
	readonly payload: {
		readonly version: GameVersionSchema.Type;
		readonly config: CompiledGameConfigSchema.Type;
		readonly resources: ReadonlyArray<LoadedGameDirectoryResource>;
	};
}

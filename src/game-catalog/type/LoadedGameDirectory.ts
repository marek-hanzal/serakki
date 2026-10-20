import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import { type SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { type GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { type VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import { type LoadedGameDirectoryResource } from "~/game-catalog/type/LoadedGameDirectoryResource";
export interface LoadedGameDirectory {
	readonly descriptor: GameDirectoryDescriptor;
	readonly payload: {
		readonly version: GameVersionSchema.Type;
		readonly serakki: SerakkiVersionSchema.Type;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<LoadedGameDirectoryResource>;
		readonly resourceAccess?: BunnyDirectoryAccessSchema.Type;
	};
}

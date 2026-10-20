import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
export interface LoadedGameDirectoryResource {
	readonly uid: string;
	readonly type: ResourceTypeSchema.Type;
	readonly url: string;
}

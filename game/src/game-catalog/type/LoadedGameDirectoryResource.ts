import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
export interface LoadedGameDirectoryResource {
	readonly uid: number;
	readonly type: ResourceTypeSchema.Type;
	readonly url: string;
}

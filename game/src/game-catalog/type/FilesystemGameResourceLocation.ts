import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
export interface FilesystemGameResourceLocation {
	readonly root: string;
	readonly path: string;
	readonly type: ResourceTypeSchema.Type;
}

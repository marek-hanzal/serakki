import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
export interface PlayableResource {
	readonly uid: string;
	readonly type: ResourceTypeSchema.Type;
}

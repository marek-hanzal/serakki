import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
export interface PlayableResource {
	readonly uid: number;
	readonly type: ResourceTypeSchema.Type;
}

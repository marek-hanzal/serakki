import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** One immutable Material definition resolved to this session's resource capabilities. */
export interface ArtworkMaterial {
	readonly definition: MaterialSchema.Type;
	readonly albedo: MediaUrl;
	readonly normal?: MediaUrl;
	readonly roughness?: MediaUrl;
	readonly metallic?: MediaUrl;
	readonly specular?: MediaUrl;
	readonly emissive?: MediaUrl;
	readonly glow?: MediaUrl;
}

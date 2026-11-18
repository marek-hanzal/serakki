import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** One immutable Material definition resolved to this session's resource capabilities. */
export interface ArtworkMaterial {
	readonly definition: MaterialSchema.Type;
	readonly surface?: MediaUrl;
	readonly transmission?: MediaUrl;
	readonly mask?: MediaUrl;
	readonly bloom?: MediaUrl;
	readonly glowBloom?: MediaUrl;
	readonly albedo: MediaUrl;
	readonly normal?: MediaUrl;
	readonly emissive?: MediaUrl;
	readonly glow?: MediaUrl;
}

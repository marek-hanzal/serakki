import type { Texture } from "three/webgpu";
import type { MaterialBakeSchema } from "~/artwork-material/schema/MaterialBakeSchema";

/** Silhouette geometry excludes padding. Material uses packed R/G; dynamic Board AO retains alpha. */
export interface ArtworkShadowMask extends Readonly<MaterialBakeSchema.Type["mask"]> {
	readonly texture: Texture;
}

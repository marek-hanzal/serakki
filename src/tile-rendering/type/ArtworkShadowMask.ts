import type { Texture } from "three/webgpu";

/** A blurred alpha silhouette; padding belongs to the mask, never the Item's footprint. */
export interface ArtworkShadowMask {
	readonly texture: Texture;
	readonly width: number;
	readonly height: number;
	readonly padding: number;
}

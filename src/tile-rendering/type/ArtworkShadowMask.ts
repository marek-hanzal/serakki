import type { Texture } from "three/webgpu";

/** Silhouette geometry excludes padding. Material uses packed R/G; dynamic Board AO retains alpha. */
export interface ArtworkShadowMask {
	readonly texture: Texture;
	readonly width: number;
	readonly height: number;
	readonly padding: number;
}

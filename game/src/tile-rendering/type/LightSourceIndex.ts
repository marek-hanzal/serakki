import type { Texture, Vector4 } from "three/webgpu";

/** Borrowed source-order lookup; the index owner outlives ground and Artwork materials. */
export interface LightSourceIndex {
	readonly texture: Texture;
	/** XY origin, cell span, column count. */
	readonly bounds: Vector4;
	/** Row count, 32-bit words per cell, texture width, enabled. */
	readonly layout: Vector4;
}

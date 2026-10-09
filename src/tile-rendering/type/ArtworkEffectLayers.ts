import type { RenderLayer } from "pixi.js";

/** Scene draw order; effects retain their visual parent for transforms and lifetime. */
export interface ArtworkEffectLayers {
	readonly multiply: RenderLayer;
	readonly screen: RenderLayer;
}

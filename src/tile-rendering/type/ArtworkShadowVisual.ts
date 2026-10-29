import type { Container, MeshPlane } from "pixi.js";
import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

export namespace ArtworkShadowVisual {
	export interface Layout {
		readonly inset: number;
		readonly size: number;
		readonly secondaryInset: number;
	}
}

/** Physical artwork and shadow bounds, shared by live actors and static Studio previews. */
export interface ArtworkShadowVisual {
	readonly shadowContainer: Container;
	readonly primaryShadow: MeshPlane;
	readonly compositeShadow: MeshPlane;
	readonly primaryNightShadow: MeshPlane;
	readonly compositeNightShadow: MeshPlane;
	size: number;
	shadowLift: number;
	shadowLighting: ArtworkShadowLighting;
	artworkLayout?: ArtworkShadowVisual.Layout;
}

export namespace ArtworkShadowLighting {
	export interface Light {
		readonly alpha: number;
		readonly color: number;
		readonly length: number;
		readonly offset: number;
	}
}

/** Two independently projected silhouettes share the same cached alpha texture. */
export interface ArtworkShadowLighting {
	readonly day: ArtworkShadowLighting.Light;
	readonly night: ArtworkShadowLighting.Light;
}

/** Surface-only preview controls; source energy and gameplay light facts remain unchanged. */
export interface ArtworkSurfaceLighting {
	readonly enabled: boolean;
	/** Virtual source height in Board cells, used for incidence and reflection angles. */
	readonly height: number;
	readonly view: "lit" | "normal" | "original" | "clay" | "roughness" | "metallic" | "specular";
}

import { z } from "zod";

/** Selects Artwork by canonical usage, including exact Material map assignments. */
export const ArtworkCollectionFilterSchema = z
	.enum({
		All: "all",
		Unused: "unused",
		Albedo: "albedo",
		Normal: "normal",
		Roughness: "roughness",
		Metallic: "metallic",
		Specular: "specular",
		Translucency: "translucency",
		Thickness: "thickness",
		Emissive: "emissive",
		Glow: "glow",
	})
	.meta({
		id: "ArtworkCollectionFilterSchema",
		description: "The usage filter shared by the Studio and artwork collection tools.",
	});

export type ArtworkCollectionFilterSchema = typeof ArtworkCollectionFilterSchema;

export namespace ArtworkCollectionFilterSchema {
	export type Type = z.infer<ArtworkCollectionFilterSchema>;
}

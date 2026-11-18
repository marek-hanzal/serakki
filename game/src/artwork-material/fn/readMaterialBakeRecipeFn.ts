import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

/** Prepared pixel dependencies; live response strength, tint and light position stay uniforms. */
export const readMaterialBakeRecipeFn = (material: MaterialSchema.Type) => ({
	inputs: {
		albedo: material.artworkUid,
		roughness: material.roughness?.artworkUid,
		metallic: material.metallic?.artworkUid,
		specular: material.specular?.artworkUid,
		transmissionNormal:
			material.translucency === undefined ? undefined : material.normal?.artworkUid,
		translucency: material.translucency?.artworkUid,
		thickness: material.translucency?.thicknessArtworkUid,
		emissive: material.emissive?.artworkUid,
		glow: material.glow?.artworkUid,
	},
	transmission:
		material.translucency === undefined
			? undefined
			: {
					density: material.translucency.density,
					radius: material.translucency.radius,
					normalStrength: material.normal?.strength ?? 0,
				},
	emissiveRadius: material.emissive?.bloom.radius,
	glowRadius: material.glow?.bloom.radius,
});

import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

/** Only source maps and blur radii change pixels; tint, strength, offset and scalar factors stay uniforms. */
export const readMaterialBakeRecipeFn = (material: MaterialSchema.Type) => ({
	inputs: {
		albedo: material.artworkUid,
		roughness: material.roughness?.artworkUid,
		metallic: material.metallic?.artworkUid,
		specular: material.specular?.artworkUid,
		emissive: material.emissive?.artworkUid,
		glow: material.glow?.artworkUid,
	},
	emissiveRadius: material.emissive?.bloom.radius,
	glowRadius: material.glow?.bloom.radius,
});

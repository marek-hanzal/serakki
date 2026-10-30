import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

export const createTestMaterial = (uid: string, artworkUid: string): MaterialSchema.Type => ({
	uid,
	title: uid,
	artworkUid,
	roughness: {
		factor: 0.65,
	},
	metallic: {
		factor: 0,
	},
	specular: {
		factor: 1,
	},
});

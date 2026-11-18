import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

export const createTestMaterial = (
	uid: number,
	artworkUid: number,
	title = `Material ${uid}`,
): MaterialSchema.Type => ({
	uid,
	title,
	artworkUid,
});

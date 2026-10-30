import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

export const createTestMaterial = (uid: string, artworkUid: string): MaterialSchema.Type => ({
	uid,
	title: uid,
	artworkUid,
});

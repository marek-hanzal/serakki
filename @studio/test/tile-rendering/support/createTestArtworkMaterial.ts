import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
export const createTestArtworkMaterial = ({
	materialUid,
	artworkUid,
	albedo,
}: {
	readonly materialUid: number;
	readonly artworkUid: number;
	readonly albedo: MediaUrl;
}): ArtworkMaterial => ({
	definition: createTestMaterial(materialUid, artworkUid),
	albedo,
});

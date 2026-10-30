import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const createTestArtworkMaterial = (albedo: MediaUrl): ArtworkMaterial => ({
	definition: createTestMaterial(
		`material:${readMediaUrlKeyFn(albedo)}`,
		`artwork:${readMediaUrlKeyFn(albedo)}`,
	),
	albedo,
});

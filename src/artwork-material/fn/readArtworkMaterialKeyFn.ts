import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";

/** Complete static-pixel identity: definition settings and every assigned media revision. */
export const readArtworkMaterialKeyFn = (material: ArtworkMaterial): string =>
	JSON.stringify([
		material.definition,
		...[
			material.albedo,
			material.surface,
			material.transmission,
			material.mask,
			material.bloom,
			material.glowBloom,
			material.normal,
			material.emissive,
			material.glow,
		].map((source) => (source === undefined ? null : readMediaUrlKeyFn(source))),
	]);

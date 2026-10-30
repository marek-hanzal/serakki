import { useMemo } from "react";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";

/** Keeps the definition and every assigned map bound to one complete resource revision. */
export const usePreviewMaterial = (
	definition: MaterialSchema.Type | undefined,
): ArtworkMaterial | undefined => {
	const albedo = useResourceUrl(definition?.artworkUid);
	const normal = useResourceUrl(definition?.normal?.artworkUid);
	const roughness = useResourceUrl(definition?.roughness?.artworkUid);
	const metallic = useResourceUrl(definition?.metallic?.artworkUid);
	const specular = useResourceUrl(definition?.specular?.artworkUid);
	const emissive = useResourceUrl(definition?.emissive?.artworkUid);
	const glow = useResourceUrl(definition?.glow?.artworkUid);
	return useMemo(() => {
		if (definition === undefined || albedo === undefined) return undefined;
		const complete = [
			[
				definition.normal?.artworkUid,
				normal,
			],
			[
				definition.roughness?.artworkUid,
				roughness,
			],
			[
				definition.metallic?.artworkUid,
				metallic,
			],
			[
				definition.specular?.artworkUid,
				specular,
			],
			[
				definition.emissive?.artworkUid,
				emissive,
			],
			[
				definition.glow?.artworkUid,
				glow,
			],
		].every(([uid, url]) => uid === undefined || url !== undefined);
		return complete
			? {
					definition,
					albedo,
					normal,
					roughness,
					metallic,
					specular,
					emissive,
					glow,
				}
			: undefined;
	}, [
		definition,
		albedo,
		normal,
		roughness,
		metallic,
		specular,
		emissive,
		glow,
	]);
};

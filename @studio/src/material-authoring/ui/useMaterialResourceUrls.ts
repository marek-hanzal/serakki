import { readMaterialTextureChannelsFn } from "~/artwork-material/fn/readMaterialTextureChannelsFn";
import { useMemo } from "react";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { useResourceUrls } from "~studio/authoring-session/ui/useResourceUrls";

/** Material previews pin their prepared textures and prepared Artwork from the same project publication. */
export const useMaterialResourceUrls = (materials: readonly MaterialSchema.Type[]) => {
	const requested = useMemo(
		() => ({
			bakes: materials.flatMap((material) =>
				material.baked === undefined
					? []
					: readMaterialTextureChannelsFn(material).flatMap((channel) => {
							const uid = readMaterialBakeResourceUidFn(material, channel);
							return uid === undefined
								? []
								: [
										uid,
									];
						}),
			),
			artwork: materials.flatMap((material) =>
				[
					material.artworkUid,
					material.normal?.artworkUid,
					material.emissive?.artworkUid,
					material.glow?.artworkUid,
				].filter((uid) => uid !== undefined),
			),
		}),
		[
			materials,
		],
	);
	const bakes = useResourceUrls(requested.bakes),
		artwork = useResourceUrls(requested.artwork, "pack");
	return useMemo(
		() => ({
			urls: new Map([
				...bakes,
				...artwork,
			]),
			ready: requested.artwork.every((uid) => artwork.has(uid)),
		}),
		[
			requested,
			bakes,
			artwork,
		],
	);
};

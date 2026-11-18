import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";

export const readMaterialTextureChannelsFn = (
	material: MaterialSchema.Type,
): MaterialBake.Channel[] => [
	...(material.translucency === undefined
		? []
		: [
				"transmission" as const,
			]),
	"mask",
	...([
		material.roughness,
		material.metallic,
		material.specular,
	].some((slot) => slot?.artworkUid !== undefined)
		? [
				"surface" as const,
			]
		: []),
	...(material.emissive !== undefined && material.emissive.bloom.radius > 0
		? [
				"bloom" as const,
			]
		: []),
	...(material.glow !== undefined && material.glow.bloom.radius > 0
		? [
				"glowBloom" as const,
			]
		: []),
];

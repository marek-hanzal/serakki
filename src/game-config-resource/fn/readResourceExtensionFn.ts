import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export const readResourceExtensionFn = (type: ResourceTypeSchema.Type, uid = "") => {
	if (type === "material")
		return uid.endsWith(".bloom") || uid.endsWith(".glowBloom") ? "f16" : "avif";
	return {
		artwork: "avif",
		image: "avif",
		music: "ogg",
		sfx: "ogg",
	}[type];
};

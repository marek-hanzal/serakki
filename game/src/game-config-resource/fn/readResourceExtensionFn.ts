import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

export const readResourceExtensionFn = (type: ResourceTypeSchema.Type) => {
	return {
		material: "bin",
		artwork: "avif",
		image: "avif",
		music: "ogg",
		sfx: "ogg",
	}[type];
};

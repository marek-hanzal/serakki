import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** Derives the delivery MIME type from Serakki's stricter semantic resource type. */
export const readResourceContentTypeFn = (type: ResourceTypeSchema.Type) =>
	({
		artwork: "image/avif",
		image: "image/avif",
		music: "audio/ogg",
		sfx: "audio/ogg",
		material: "application/octet-stream",
	})[type];

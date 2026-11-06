import { z } from "zod";

/** Semantic resource kinds currently admitted by portable projects and game directories. */
export const ResourceTypeSchema = z.enum([
	"artwork",
	"image",
	"music",
	"sfx",
	"material",
]);

export type ResourceTypeSchema = typeof ResourceTypeSchema;

export namespace ResourceTypeSchema {
	export type Type = z.infer<ResourceTypeSchema>;
}

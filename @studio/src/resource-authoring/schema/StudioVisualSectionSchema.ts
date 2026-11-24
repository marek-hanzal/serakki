import { z } from "zod";

/** The routed sections of one Artwork or Image detail. */
export const StudioVisualSectionSchema = z.enum([
	"overview",
	"usage",
	"delete",
]);

export type StudioVisualSectionSchema = typeof StudioVisualSectionSchema;

export namespace StudioVisualSectionSchema {
	export type Type = z.infer<StudioVisualSectionSchema>;
}

import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

const scalarMap = z
	.object({
		factor: z
			.number()
			.min(0)
			.max(1)
			.describe("Constant value, or multiplier when a map is assigned."),
		artworkUid: IdSchema.optional().describe(
			"Optional grayscale Artwork sampled as linear scalar data.",
		),
	})
	.strict();

/** One authored surface; every image reference has the Artwork semantic type. */
export const MaterialSchema = z
	.object({
		uid: IdSchema,
		title: TitleSchema,
		artworkUid: IdSchema.describe(
			"The base-color Artwork. Its alpha owns the visible silhouette.",
		),
		normal: z
			.object({
				artworkUid: IdSchema,
				strength: z.number().min(0).max(2),
				influence: z.number().min(0).max(1),
			})
			.strict()
			.optional()
			.describe("Tangent-space normal Artwork: +X right, +Y up, +Z toward the viewer."),
		roughness: scalarMap.describe("Surface roughness: 0 smooth, 1 rough."),
		metallic: scalarMap.describe("Metal coverage: 0 dielectric, 1 metal."),
		specular: scalarMap.describe(
			"Dielectric reflection weight: 0 off, 1 standard. Metals use base color.",
		),
	})
	.strict()
	.meta({
		id: "MaterialSchema",
		description:
			"A reusable Artwork material with normal, roughness, metallic and specular maps.",
	});

export type MaterialSchema = typeof MaterialSchema;
export namespace MaterialSchema {
	export type Type = z.infer<MaterialSchema>;
}

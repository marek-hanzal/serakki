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
		roughness: scalarMap
			.optional()
			.describe(
				"Surface roughness: 0 smooth, 1 rough. Omission disables this channel (fully rough).",
			),
		metallic: scalarMap
			.optional()
			.describe("Metal coverage: 0 dielectric, 1 metal. Omission disables metal response."),
		specular: scalarMap
			.optional()
			.describe(
				"Dielectric reflection weight: 0 off, 1 standard. Omission disables dielectric reflection. Metals use base color.",
			),
		emissive: z
			.object({
				artworkUid: IdSchema.optional().describe(
					"Optional sRGB emission Artwork; RGB sets emitted color and alpha masks its intensity. Its canvas aligns with base Artwork.",
				),
				color: z
					.string()
					.regex(
						/^#[\da-fA-F]{6}$/u,
						"Use a six-digit hexadecimal color such as #FFD080.",
					)
					.describe(
						"Emission tint. Without a map, this color covers the base Artwork silhouette.",
					),
				intensity: z
					.number()
					.min(0)
					.max(64)
					.describe(
						"Visual emission strength, including in complete darkness. Does not emit Engine light.",
					),
				bloom: z
					.object({
						intensity: z
							.number()
							.min(0)
							.max(4)
							.describe(
								"Halo strength derived from this Material's emission; 0 disables bloom.",
							),
						radius: z
							.number()
							.min(0)
							.max(1)
							.describe(
								"Bloom spread in full original Artwork widths, independent of image trimming.",
							),
					})
					.strict(),
			})
			.strict()
			.optional()
			.describe(
				"Self-lit surface and derived bloom. Independent of Item Lighting and reflected surface response.",
			),
		glow: z
			.object({
				artworkUid: IdSchema.describe(
					"Independent sRGB emission Artwork. RGB and alpha own its light mask; base Artwork alpha does not clip it.",
				),
				color: z.string().regex(/^#[\da-fA-F]{6}$/u),
				intensity: z.number().min(0).max(64),
				offset: z
					.object({
						x: z.number().min(-100).max(100),
						y: z.number().min(-100).max(100),
					})
					.strict()
					.describe(
						"Board-axis offset in percent of one full tile, independent of Artwork scale. Positive X moves right, positive Y down.",
					),
				bloom: z
					.object({
						intensity: z.number().min(0).max(4),
						radius: z.number().min(0).max(1),
					})
					.strict(),
			})
			.strict()
			.optional()
			.describe(
				"Independent visual emission above lit world artwork and below UI. Neither casts shadows nor contributes Engine light; works without surface Emissive.",
			),
	})
	.strict()
	.meta({
		id: "MaterialSchema",
		description:
			"A reusable Artwork material with surface maps, emission, independent Glow and material-owned bloom.",
	});

export type MaterialSchema = typeof MaterialSchema;
export namespace MaterialSchema {
	export type Type = z.infer<MaterialSchema>;
}

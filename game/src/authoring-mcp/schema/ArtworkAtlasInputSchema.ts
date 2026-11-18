import { ProjectDetailTokenSchema } from "~/authoring-mcp/schema/ProjectDetailTokenSchema";
import { ArtworkCollectionInputSchema } from "~/authoring-mcp/schema/ArtworkCollectionInputSchema";
import { z } from "zod";

import { ArtworkAtlasMaxCells } from "~/authoring-mcp/constant/ArtworkAtlasMaxCells";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const ArtworkAtlasInputSchema = z
	.object({
		token: ProjectDetailTokenSchema,
		collection: ArtworkCollectionInputSchema.pick({
			query: true,
			filter: true,
			limit: true,
		})
			.optional()
			.describe("Original Artwork collection filters and limit for a stale Preview restart."),
		artworks: z
			.array(
				z
					.object({
						artworkId: IdSchema.describe(
							"An exact Artwork UID from artwork_collection.",
						),
						showArtworkId: z
							.boolean()
							.optional()
							.describe("Burn this cell's exact Artwork UID into the image."),
					})
					.strict(),
			)
			.min(1)
			.max(ArtworkAtlasMaxCells)
			.describe("One to nine Artwork cells in row-major order, at most three columns."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:artwork-atlas-input",
		title: "Artwork atlas input",
		description: "A transparent grid of up to nine bounded Artwork previews.",
	});

export type ArtworkAtlasInputSchema = typeof ArtworkAtlasInputSchema;

export namespace ArtworkAtlasInputSchema {
	export type Type = z.infer<ArtworkAtlasInputSchema>;
}

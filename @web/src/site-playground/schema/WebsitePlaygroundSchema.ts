import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { DescriptionSchema } from "~/game-value/schema/DescriptionSchema";
import { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import { WebsiteImagesSchema } from "~web/site-playground/schema/WebsiteImagesSchema";
import { websiteBoardSlots } from "~web/site-playground/constant/websiteBoardSlots";
import { websiteDiscoverySlots } from "~web/site-playground/constant/websiteDiscoverySlots";

const itemPreviewSchema = z.strictObject({
	description: DescriptionSchema.optional(),
	artwork: z.strictObject({
		artworkUid: IdSchema.describe("Resolved Artwork resource UID."),
		scale: ArtworkSchema.shape.scale,
	}),
});

/** Build-derived page metadata; interactive surfaces fetch and admit the complete pack. */
export const WebsitePlaygroundSchema = z.strictObject({
	projectId: OpaqueIdSchema,
	images: WebsiteImagesSchema,
	resources: z.record(IdKeySchema, z.url()),
	boards: z.partialRecord(z.enum(websiteBoardSlots), IdSchema),
	discoveries: z.partialRecord(z.enum(websiteDiscoverySlots), itemPreviewSchema),
	production: z
		.strictObject({
			boardUid: IdSchema,
			itemUid: IdSchema,
			startProductionUid: IdSchema,
			item: itemPreviewSchema,
		})
		.optional(),
	packUrl: z.url(),
	packHash: z.string().regex(/^[a-f0-9]{64}$/),
});

export type WebsitePlaygroundSchema = typeof WebsitePlaygroundSchema;
export namespace WebsitePlaygroundSchema {
	export type Type = z.infer<WebsitePlaygroundSchema>;
}

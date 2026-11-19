import { OpaqueIdSchema } from "../../../../@game/src/game-value/schema/OpaqueIdSchema.ts";
import { z } from "zod";
import { IdSchema } from "../../../../@game/src/game-value/schema/IdSchema.ts";
import { DescriptionSchema } from "../../../../@game/src/game-value/schema/DescriptionSchema.ts";
import { ArtworkSchema } from "../../../../@game/src/item-definition/schema/ArtworkSchema.ts";
import { boardDemoSlots } from "../../board-demo/constant/boardDemoSlots.ts";
import site from "../../../site.json" with { type: "json" };

const itemPreviewSchema = z.strictObject({
	uid: IdSchema,
	description: DescriptionSchema.optional(),
	artwork: z.strictObject({
		artworkUid: IdSchema.describe("Resolved Artwork resource UID."),
		scale: ArtworkSchema.shape.scale,
	}),
});

/** Build-derived page metadata; interactive surfaces fetch and admit the complete pack. */
export const SiteContentSchema = z.strictObject({
	projectId: OpaqueIdSchema,
	images: z.record(z.enum(Object.keys(site.images)), IdSchema),
	boards: z.record(z.enum(boardDemoSlots), IdSchema),
	discoveries: z.array(itemPreviewSchema),
	production: z.strictObject({
		boardUid: IdSchema,
		itemUid: IdSchema,
		startProductionUid: IdSchema,
		item: itemPreviewSchema,
	}),
	packUrl: z.url(),
	packHash: z.string().regex(/^[a-f0-9]{64}$/),
});

export type SiteContentSchema = typeof SiteContentSchema;
export namespace SiteContentSchema {
	export type Type = z.infer<SiteContentSchema>;
}

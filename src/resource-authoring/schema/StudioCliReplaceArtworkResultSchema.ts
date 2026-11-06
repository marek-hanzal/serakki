import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const StudioCliReplaceArtworkResultSchema = z.strictObject({
	artworkId: IdSchema,
	token: IdSchema,
});

export type StudioCliReplaceArtworkResultSchema = typeof StudioCliReplaceArtworkResultSchema;
export namespace StudioCliReplaceArtworkResultSchema {
	export type Type = z.infer<StudioCliReplaceArtworkResultSchema>;
}

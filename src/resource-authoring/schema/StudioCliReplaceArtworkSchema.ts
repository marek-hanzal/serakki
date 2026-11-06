import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const StudioCliReplaceArtworkSchema = z.strictObject({
	operation: z.literal("replace-artwork"),
	projectId: IdSchema,
	artworkId: IdSchema,
	token: IdSchema,
	path: z.string().min(1),
});

export type StudioCliReplaceArtworkSchema = typeof StudioCliReplaceArtworkSchema;
export namespace StudioCliReplaceArtworkSchema {
	export type Type = z.infer<StudioCliReplaceArtworkSchema>;
}

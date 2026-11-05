import { IdSchema } from "~/game-value/schema/IdSchema";
import { z } from "zod";

/** ChatGPT file params use this exact top-level file object shape. */
export const ArtworkImportInputSchema = z
	.object({
		file: z
			.object({
				download_url: z.string().url(),
				file_id: z.string().min(1),
				mime_type: z.string().optional(),
				file_name: z.string().optional(),
			})
			.strict(),
		token: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:artwork-import-input",
		title: "Artwork import input",
		description: "One ChatGPT file and the current Studio project token.",
	});

export type ArtworkImportInputSchema = typeof ArtworkImportInputSchema;

export namespace ArtworkImportInputSchema {
	export type Type = z.infer<ArtworkImportInputSchema>;
}

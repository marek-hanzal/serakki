import { z } from "zod";

import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/**
 * Game metadata and the default dimensions used when authoring a new Space definition.
 */
export const MetaSchema = z
	.object({
		/**
		 * Stable ID of this game configuration.
		 */
		id: IdSchema.describe("The stable ID of this game configuration."),
		/**
		 * Human-readable title of this game.
		 */
		title: TitleSchema.describe("The human-readable title of this game."),
		introduction: z
			.string()
			.optional()
			.describe(
				"Optional Markdown letter shown before entering the world for a new or unacknowledged save. Saves with entrySeen=true skip both tutorial and letter.",
			),
		/**
		 * Default dimensions for newly created Space definitions.
		 */
		defaultSpaceSize: SizeSchema.describe(
			"Initial dimensions for a newly created Space definition. Existing Spaces keep their own dimensions.",
		),
	})
	.strict()
	.meta({
		id: "MetaSchema",
		description: "Core game metadata and default dimensions for newly created Spaces.",
	});

export type MetaSchema = typeof MetaSchema;

export namespace MetaSchema {
	export type Type = z.infer<MetaSchema>;
}

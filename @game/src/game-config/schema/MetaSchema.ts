import { z } from "zod";

import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

export const MetaSchema = z
	.object({
		id: OpaqueIdSchema.describe(
			"The stable ID of this game configuration; saved games belong to it, so changing it makes existing saves see a different game.",
		),
		title: TitleSchema.describe("The human-readable title of this game."),
		introduction: z
			.string()
			.optional()
			.describe(
				"Optional Markdown letter shown as the final entry screen before entering the world. Outside New Game, a Current save skips entry.",
			),
		defaultSpaceSize: SizeSchema.describe(
			"Initial dimensions for a newly created Space definition. Existing Spaces keep their own dimensions.",
		),
	})
	.strict()
	.meta({
		id: "MetaSchema",
		description: "Core game metadata and default dimensions for newly created Spaces.",
	});

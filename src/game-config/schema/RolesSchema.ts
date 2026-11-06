import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/** Resource roles assign media UIDs to the game shell. */
export const RolesSchema = z
	.object({
		hero: IdSchema.describe("The Image UID used as the game splash hero."),
		icon: IdSchema.optional().describe(
			"Optional Artwork resource UID for the project preview icon.",
		),
		"avatar-01": IdSchema.optional(),
		"avatar-02": IdSchema.optional(),
		"avatar-03": IdSchema.optional(),
		"avatar-04": IdSchema.optional(),
		"avatar-05": IdSchema.optional(),
		"avatar-06": IdSchema.optional(),
		"avatar-07": IdSchema.optional(),
		"avatar-08": IdSchema.optional(),
	})
	.strict()
	.meta({
		id: "resource.RolesSchema",
		description:
			"Resource roles assign the hero Image, optional preview icon Artwork and optional avatar Images. The media inventories are stored separately.",
	});

export type RolesSchema = typeof RolesSchema;

export namespace RolesSchema {
	export type Type = z.infer<RolesSchema>;
}

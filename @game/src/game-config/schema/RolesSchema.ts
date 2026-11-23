import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";

/** Resource roles assign media UIDs to the game shell. */
export const RolesSchema = z
	.object({
		icon: IdSchema.optional().describe(
			"Optional Artwork resource UID for the project preview icon.",
		),
	})
	.strict()
	.meta({
		id: "resource.RolesSchema",
		description:
			"Resource roles assign the optional preview icon Artwork. The media inventories are stored separately.",
	});

import { z } from "zod";
import { PointLightSchema } from "~/lighting/schema/PointLightSchema";
import { ShadowOffsetSchema } from "~/lighting/schema/ShadowOffsetSchema";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

/** Omission on an Item denotes a passive shadow caster; authored controls may disable casting. */
export const ItemLightingSchema = z
	.object({
		shadow: z
			.boolean()
			.describe(
				"Whether nearby lights cast this Item's shadow; it receives and emits light either way.",
			),
		shadowOffset: ShadowOffsetSchema.describe(
			"Aligns this Item's shadows in percent of one tile. Zero follows the picture; positive X moves right and positive Y down.",
		),
		occlusionColor: AtmosphereColorSchema.describe(
			"Color that darkens the lit Board just below this Item as a soft contact outline; white turns it off, and it works without shadow casting.",
		),
		source: PointLightSchema.optional().describe(
			"Optional light emitted into the surroundings, independent of material emission and bloom.",
		),
	})
	.strict()
	.meta({
		id: "ItemLightingSchema",
	});
export type ItemLightingSchema = typeof ItemLightingSchema;
export namespace ItemLightingSchema {
	export type Type = z.infer<ItemLightingSchema>;
}

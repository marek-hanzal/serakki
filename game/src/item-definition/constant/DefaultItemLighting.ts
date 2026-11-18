import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";

/** An omitted capability uses this passive caster and contact-shadow appearance. */
export const DefaultItemLighting = {
	shadow: true,
	shadowOffset: {
		x: 0,
		y: 0,
	},
	occlusionColor: "#241B30",
} as const satisfies ItemLightingSchema.Type;

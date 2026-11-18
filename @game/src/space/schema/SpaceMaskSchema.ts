import { z } from "zod";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Disabled coordinates; an empty mask leaves the enclosing rectangle fully usable. */
export const SpaceMaskSchema = z.array(PositionSchema).meta({
	id: "SpaceMaskSchema",
	description:
		"Disabled Board cells. An empty array enables the entire width-by-height rectangle.",
	uniqueItems: true,
});

export type SpaceMaskSchema = typeof SpaceMaskSchema;
export namespace SpaceMaskSchema {
	export type Type = z.infer<SpaceMaskSchema>;
}

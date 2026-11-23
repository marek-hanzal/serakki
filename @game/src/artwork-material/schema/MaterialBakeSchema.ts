import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

const dimensions = z.strictObject({
	width: z.number().int().positive(),
	height: z.number().int().positive(),
});

/** Generated placement and texture sizes live with the Material, never in another file. */
export const MaterialBakeSchema = z.strictObject({
	resources: z.partialRecord(
		z.enum([
			"surface",
			"transmission",
			"mask",
			"bloom",
			"glowBloom",
		]),
		IdSchema,
	),
	/** Decoded albedo coverage in source-image coordinates, with exclusive right/bottom edges. */
	alphaBounds: z.strictObject({
		left: z.number(),
		top: z.number(),
		right: z.number(),
		bottom: z.number(),
	}),
	mask: dimensions.extend({
		padding: z.number().int().nonnegative(),
	}),
	bloom: dimensions.optional(),
	glowBloom: dimensions.optional(),
});
export type MaterialBakeSchema = typeof MaterialBakeSchema;
export namespace MaterialBakeSchema {
	export type Type = z.infer<MaterialBakeSchema>;
}

import { z } from "zod";
import { InfluenceSchema } from "./InfluenceSchema";

/** The owner supplies the allowed base and adjustment numbers in its own units. */
export const createModValueSchemaFn = (base: z.ZodNumber, adjust: z.ZodNumber) => {
	const [multiplier, adjustment] = InfluenceSchema.shape.modifier.options;
	const influence = InfluenceSchema.extend({
		modifier: z.discriminatedUnion(
			"type",
			[
				multiplier,
				adjustment.extend({
					adjust,
				}),
			],
			{
				error: "Add a supported change before saving this Influence.",
			},
		),
	});
	return z.strictObject({
		base,
		influences: z
			.array(influence)
			.refine(
				(values) => new Set(values.map(({ uid }) => uid)).size === values.length,
				"Influence UIDs must be unique within this value.",
			)
			.optional()
			.describe("Ordered Item-local conditional changes to this value."),
	});
};

export const ModValueSchema = createModValueSchemaFn(z.number(), z.number()).meta({
	id: "ModValueSchema",
});

export type ModValueSchema = typeof ModValueSchema;
export namespace ModValueSchema {
	export type Type = z.infer<ModValueSchema>;
}

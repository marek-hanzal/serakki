import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** Material required for one run; an omitted maximum accepts all available matches. */
export const MaterialQuantitySchema = z
	.object({
		min: NonNegativeIntegerSchema,
		max: NonNegativeIntegerSchema.optional(),
	})
	.strict()
	.refine((quantity) => quantity.max === undefined || quantity.max >= quantity.min, {
		message: "max must be greater than or equal to min",
	})
	.meta({
		id: "input.MaterialQuantitySchema",
		description:
			"Inclusive material bounds. Zero minimum is optional; omitted maximum is unlimited. Canonical validation requires max >= min when max is present.",
		"x-serakki-canonical-validation": [
			"quantity-bound-ordering",
		],
	});

export type MaterialQuantitySchema = typeof MaterialQuantitySchema;
export namespace MaterialQuantitySchema {
	export type Type = z.infer<MaterialQuantitySchema>;
}

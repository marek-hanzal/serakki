import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A published one-time EUR Price in integer euro cents, including explicit zero. */
export const PriceSchema = z.strictObject({
	id: IdSchema,
	amount: z.number().int().nonnegative(),
});

export type PriceSchema = typeof PriceSchema;
export namespace PriceSchema {
	export type Type = z.infer<PriceSchema>;
}

import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A published one-time Price; EUR and USD amounts are integer cents, including explicit zero. */
export const PriceSchema = z.strictObject({
	id: IdSchema,
	currency: z.enum([
		"eur",
		"usd",
	]),
	amount: z.number().int().nonnegative(),
});

export type PriceSchema = typeof PriceSchema;
export namespace PriceSchema {
	export type Type = z.infer<PriceSchema>;
}

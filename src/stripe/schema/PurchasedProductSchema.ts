import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A currently observed purchase Product, including Products that grant no Features. */
export const PurchasedProductSchema = z.strictObject({
	id: IdSchema,
	code: IdSchema.refine((value) => value.trim().length > 0),
	features: z.array(IdSchema.refine((value) => value.trim().length > 0)),
});
export type PurchasedProductSchema = typeof PurchasedProductSchema;
export namespace PurchasedProductSchema {
	export type Type = z.infer<PurchasedProductSchema>;
}

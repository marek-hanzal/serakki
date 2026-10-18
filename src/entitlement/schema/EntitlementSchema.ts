import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** One currently granted native Feature from an exact source Product. */
export const EntitlementSchema = z.strictObject({
	product: IdSchema,
	code: IdSchema.refine((value) => value.trim().length > 0),
	feature: IdSchema.refine((value) => value.trim().length > 0),
});

export type EntitlementSchema = typeof EntitlementSchema;
export namespace EntitlementSchema {
	export type Type = z.infer<EntitlementSchema>;
}

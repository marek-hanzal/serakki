import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** One permanent game ownership proof derived from a completed Stripe purchase. */
export const LicenseSchema = z.strictObject({
	license: IdSchema,
	product: IdSchema,
	purchase: IdSchema,
	pack: IdSchema,
});

export type LicenseSchema = typeof LicenseSchema;
export namespace LicenseSchema {
	export type Type = z.infer<LicenseSchema>;
}

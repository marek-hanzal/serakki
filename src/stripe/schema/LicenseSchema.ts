import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** One permanent application or content ownership proof; pack identifies its included base content. */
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

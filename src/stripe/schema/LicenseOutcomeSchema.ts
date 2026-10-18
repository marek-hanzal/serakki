import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { LicenseStateSchema } from "./LicenseStateSchema";

/** One processed Product outcome; unknown Stripe license codes remain evidence. */
export const LicenseOutcomeSchema = z.strictObject({
	product: IdSchema,
	license: z.string().refine((value) => value.trim().length > 0),
	state: LicenseStateSchema,
});

export type LicenseOutcomeSchema = typeof LicenseOutcomeSchema;
export namespace LicenseOutcomeSchema {
	export type Type = z.infer<LicenseOutcomeSchema>;
}

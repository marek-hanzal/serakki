import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const LicenseClaimSchema = z.strictObject({
	license: IdSchema,
	status: z.enum([
		"added",
		"owned",
		"missing",
	]),
});
export type LicenseClaimSchema = typeof LicenseClaimSchema;
export namespace LicenseClaimSchema {
	export type Type = z.infer<LicenseClaimSchema>;
}

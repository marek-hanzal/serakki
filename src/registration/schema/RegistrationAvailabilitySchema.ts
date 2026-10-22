import { z } from "zod";

/** Public estimates disclose only a ten-place bucket, never the account population. */
export const RegistrationAvailabilitySchema = z.discriminatedUnion("status", [
	z.strictObject({
		status: z.literal("open"),
		places: z.number().int().min(10).multipleOf(10),
	}),
	z.strictObject({
		status: z.literal("few"),
	}),
	z.strictObject({
		status: z.literal("closed"),
	}),
	z.strictObject({
		status: z.literal("unavailable"),
	}),
]);
export type RegistrationAvailabilitySchema = typeof RegistrationAvailabilitySchema;
export namespace RegistrationAvailabilitySchema {
	export type Type = z.infer<RegistrationAvailabilitySchema>;
}

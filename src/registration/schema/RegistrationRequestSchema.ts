import { z } from "zod";

export const RegistrationRequestSchema = z.strictObject({
	email: z.string().trim().pipe(z.email().max(254)),
	terms: z.literal(true),
	version: z.iso.date(),
});

export type RegistrationRequestSchema = typeof RegistrationRequestSchema;
export namespace RegistrationRequestSchema {
	export type Type = z.infer<RegistrationRequestSchema>;
}

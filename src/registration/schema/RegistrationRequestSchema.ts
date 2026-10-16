import { z } from "zod";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";

export const RegistrationRequestSchema = z.strictObject({
	email: z.string().trim().pipe(z.email().max(254)),
	terms: z.literal(true),
	version: z.iso.date(),
	return: LoginRequestSchema.shape.return,
});

export type RegistrationRequestSchema = typeof RegistrationRequestSchema;
export namespace RegistrationRequestSchema {
	export type Type = z.infer<RegistrationRequestSchema>;
}

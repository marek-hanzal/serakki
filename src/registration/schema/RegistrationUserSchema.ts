import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** The browser receives account identity, never the session token or Auth's internal role. */
export const RegistrationUserSchema = z.strictObject({
	id: IdSchema,
	email: z.email(),
});

export type RegistrationUserSchema = typeof RegistrationUserSchema;
export namespace RegistrationUserSchema {
	export type Type = z.infer<RegistrationUserSchema>;
}

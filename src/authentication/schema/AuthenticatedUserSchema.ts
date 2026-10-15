import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Public account identity excludes session tokens and Managed Auth's unrelated internal role. */
export const AuthenticatedUserSchema = z.strictObject({
	id: IdSchema,
	email: z.email(),
});
export type AuthenticatedUserSchema = typeof AuthenticatedUserSchema;
export namespace AuthenticatedUserSchema {
	export type Type = z.infer<AuthenticatedUserSchema>;
}

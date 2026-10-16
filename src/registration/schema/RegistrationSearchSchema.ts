import { z } from "zod";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";

export const RegistrationSearchSchema = z.object({
	return: LoginRequestSchema.shape.return.catch(undefined),
});
export type RegistrationSearchSchema = typeof RegistrationSearchSchema;
export namespace RegistrationSearchSchema {
	export type Type = z.infer<RegistrationSearchSchema>;
}

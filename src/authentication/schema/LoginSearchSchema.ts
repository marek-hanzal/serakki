import { z } from "zod";
import { LoginRequestSchema } from "./LoginRequestSchema";

export const LoginSearchSchema = z.object({
	return: LoginRequestSchema.shape.return.catch(undefined),
	error: z.string().optional().catch(undefined),
});
export type LoginSearchSchema = typeof LoginSearchSchema;
export namespace LoginSearchSchema {
	export type Type = z.infer<LoginSearchSchema>;
}

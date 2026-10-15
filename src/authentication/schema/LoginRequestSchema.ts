import { z } from "zod";

export const LoginRequestSchema = z.strictObject({
	email: z.string().trim().pipe(z.email().max(254)),
	return: z.string().max(4096).optional(),
});
export type LoginRequestSchema = typeof LoginRequestSchema;
export namespace LoginRequestSchema {
	export type Type = z.infer<LoginRequestSchema>;
}

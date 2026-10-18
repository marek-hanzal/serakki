import { z } from "zod";
import { LoginSearchSchema } from "./LoginSearchSchema";
import { LoginRequestSchema } from "./LoginRequestSchema";

export const AccountOtpSearchSchema = LoginSearchSchema.extend({
	email: LoginRequestSchema.shape.email.optional().catch(undefined),
});
export type AccountOtpSearchSchema = typeof AccountOtpSearchSchema;
export namespace AccountOtpSearchSchema {
	export type Type = z.infer<AccountOtpSearchSchema>;
}

import { z } from "zod";
import { LoginRequestSchema } from "./LoginRequestSchema";
import { EmailOtp } from "../constant/EmailOtp";

export const AccountOtpRequestSchema = LoginRequestSchema.extend({
	intent: z.enum([
		"login",
		"registration",
	]),
	otp: z.string().length(EmailOtp.length).regex(/^\d+$/),
});
export type AccountOtpRequestSchema = typeof AccountOtpRequestSchema;
export namespace AccountOtpRequestSchema {
	export type Type = z.infer<AccountOtpRequestSchema>;
}

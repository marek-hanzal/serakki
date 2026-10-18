import { z } from "zod";

const templateSchema = z.strictObject({
	html: z.string().min(1),
	text: z.string().min(1),
});

/** Only compiled OTP and welcome messages cross from the compiler into the runtime. */
export const AccountMailTemplatesSchema = z.strictObject({
	otp: templateSchema,
	welcome: templateSchema,
});

export type AccountMailTemplatesSchema = typeof AccountMailTemplatesSchema;
export namespace AccountMailTemplatesSchema {
	export type Type = z.infer<AccountMailTemplatesSchema>;
}

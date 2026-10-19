import { z } from "zod";

const templateSchema = z.strictObject({
	html: z.string().min(1),
	text: z.string().min(1),
});

/** Only the compiled OTP message crosses from the compiler into the runtime. */
export const AccountMailTemplatesSchema = z.strictObject({
	otp: templateSchema,
});

export type AccountMailTemplatesSchema = typeof AccountMailTemplatesSchema;
export namespace AccountMailTemplatesSchema {
	export type Type = z.infer<AccountMailTemplatesSchema>;
}

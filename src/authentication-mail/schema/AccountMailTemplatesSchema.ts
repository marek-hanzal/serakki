import { z } from "zod";

const templateSchema = z.strictObject({
	html: z.string().min(1),
	text: z.string().min(1),
});

/** Only the three compiled account messages cross from the compiler into the runtime. */
export const AccountMailTemplatesSchema = z.strictObject({
	login: templateSchema,
	registration: templateSchema,
	welcome: templateSchema,
});

export type AccountMailTemplatesSchema = typeof AccountMailTemplatesSchema;
export namespace AccountMailTemplatesSchema {
	export type Type = z.infer<AccountMailTemplatesSchema>;
	export type Template = z.infer<typeof templateSchema>;
}

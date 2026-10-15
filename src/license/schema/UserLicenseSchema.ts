import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Public grant dates arrive as ISO timestamps and become the domain's Date values. */
export const UserLicenseSchema = z
	.strictObject({
		license: IdSchema,
		from: z.iso
			.datetime()
			.transform((value) => new Date(value))
			.nullable(),
		to: z.iso
			.datetime()
			.transform((value) => new Date(value))
			.nullable(),
	})
	.refine(({ from, to }) => from === null || to === null || from < to, {
		message: "License end must follow its start.",
		path: [
			"to",
		],
	});

export type UserLicenseSchema = typeof UserLicenseSchema;

export namespace UserLicenseSchema {
	export type Type = z.infer<UserLicenseSchema>;
}

import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const LicenseGrantSchema = z
	.strictObject({
		user: IdSchema,
		license: IdSchema,
		from: z.date().nullable().default(null),
		to: z.date().nullable().default(null),
	})
	.refine(({ from, to }) => from === null || to === null || from < to, {
		message: "License end must follow its start.",
		path: [
			"to",
		],
	});

export type LicenseGrantSchema = typeof LicenseGrantSchema;

export namespace LicenseGrantSchema {
	export type Input = z.input<LicenseGrantSchema>;
	export type Type = z.infer<LicenseGrantSchema>;
}

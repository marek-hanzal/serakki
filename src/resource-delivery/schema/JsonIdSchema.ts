import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** JSON preserves exact UTF-16 identities through HTTP's UTF-8 query boundary. */
export const JsonIdSchema = z.string().transform((value, context) => {
	try {
		return IdSchema.parse(JSON.parse(value));
	} catch {
		context.addIssue({
			code: "custom",
			message: "Invalid resource identity.",
		});
		return z.NEVER;
	}
});
export type JsonIdSchema = typeof JsonIdSchema;
export namespace JsonIdSchema {
	export type Type = z.infer<JsonIdSchema>;
}

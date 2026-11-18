import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** JSON admits a numeric project UID at the media query boundary. */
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

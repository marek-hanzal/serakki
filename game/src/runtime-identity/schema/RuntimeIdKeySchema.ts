import { z } from "zod";
import { RuntimeIdSchema } from "./RuntimeIdSchema";

/** Sparse JSON records encode a runtime identity as canonical decimal text. */
export const RuntimeIdKeySchema = z
	.string()
	.regex(/^[1-9][0-9]*$/u)
	.transform((value) => Number(value))
	.pipe(RuntimeIdSchema)
	.meta({
		id: "RuntimeIdKeySchema",
		description: "The canonical decimal JSON key of a session runtime identity.",
	});

export type RuntimeIdKeySchema = typeof RuntimeIdKeySchema;
export namespace RuntimeIdKeySchema {
	export type Type = z.infer<RuntimeIdKeySchema>;
}

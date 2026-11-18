import { z } from "zod";
import { IdSchema } from "./IdSchema";

/** JSON object keys spell numeric UIDs as canonical decimal text only at the wire boundary. */
export const IdKeySchema = z
	.string()
	.regex(/^[1-9][0-9]*$/u)
	.transform((value) => Number(value))
	.pipe(IdSchema)
	.meta({
		id: "IdKeySchema",
		description: "The canonical decimal JSON key of a project-owned numeric UID.",
	});

export type IdKeySchema = typeof IdKeySchema;

export namespace IdKeySchema {
	export type Type = z.infer<IdKeySchema>;
}

import { z } from "zod";
import { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";

/** Each consumer chooses among unique local definitions using its own weights. */
export const LineReferencesSchema = z
	.array(LineReferenceSchema)
	.refine(
		(references) =>
			new Set(references.map(({ lineUid }) => lineUid)).size === references.length,
		{
			message: "Choose each Line only once.",
		},
	)
	.meta({
		id: "LineReferencesSchema",
		uniqueItems: true,
		"x-serakki-canonical-validation": [
			"unique-line-reference-uids",
		],
		description:
			"An ordered weighted pool. Each local lineUid may appear only once, even with a different weight; canonical admission enforces this identity constraint.",
	});
export type LineReferencesSchema = typeof LineReferencesSchema;
export namespace LineReferencesSchema {
	export type Type = z.infer<LineReferencesSchema>;
}

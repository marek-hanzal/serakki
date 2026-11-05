import { z } from "zod";
import { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

const CandidateSchema = LineReferenceSchema.omit({
	lineUid: true,
}).extend({
	line: LineSchema,
});

/** An ordered pool of complete Lines, with availability and weight at the point of selection. */
export const WeightedLinesSchema = z
	.array(CandidateSchema)
	.refine(
		(candidates) => new Set(candidates.map(({ line }) => line.uid)).size === candidates.length,
		{
			message: "Each candidate Line must have its own identity.",
		},
	)
	.meta({
		id: "WeightedLinesSchema",
		"x-serakki-canonical-validation": [
			"unique-candidate-line-uids",
		],
	});

export type WeightedLinesSchema = typeof WeightedLinesSchema;
export namespace WeightedLinesSchema {
	export type Type = z.infer<WeightedLinesSchema>;
	export type Candidate = Type[number];
}

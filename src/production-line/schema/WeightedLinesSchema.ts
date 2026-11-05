import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

const CandidateSchema = LineSchema.extend({
	available: IdSchema.optional().describe(
		"Optional owner-local Condition required for this candidate before weighted selection; omission permits availability.",
	),
	weight: z
		.number()
		.int()
		.min(1)
		.max(999)
		.default(1)
		.describe(
			"Relative chance among this consumer's eligible Lines. A weight of 3 is three times as likely as 1.",
		),
}).meta({
	id: "WeightedLineSchema",
});

/** An ordered pool of complete Lines, with availability and weight at the point of selection. */
export const WeightedLinesSchema = z
	.array(CandidateSchema)
	.refine((candidates) => new Set(candidates.map(({ uid }) => uid)).size === candidates.length, {
		message: "Each candidate Line must have its own identity.",
	})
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

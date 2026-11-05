import { z } from "zod";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OutcomeSequenceSchema } from "./OutcomeSequenceSchema";
import { OutcomeRollSchema } from "./OutcomeRollSchema";

const weight = PositiveIntegerSchema.default(1).describe(
	"The positive relative weight used to select this outcome set.",
);

/** Selection gates and weight belong to an alternative, independently of its result form. */
export const OutcomeSetSchema = z
	.discriminatedUnion("type", [
		OutcomeSequenceSchema.extend({
			weight,
			available: IdSchema.optional(),
		}),
		OutcomeRollSchema.extend({
			weight,
		}),
	])
	.meta({
		id: "OutcomeSetSchema",
		description:
			"One optionally conditional weighted alternative containing direct outcomes or ordered rolls.",
	});
export type OutcomeSetSchema = typeof OutcomeSetSchema;
export namespace OutcomeSetSchema {
	export type Type = z.infer<OutcomeSetSchema>;
}

import { z } from "zod";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";

const durationMs = TimeSchema.min(100);

/** One active-time countdown and one opportunity to run its authored action. */
export const LifetimeSchema = z
	.union([
		DirectOutcomeSequenceSchema.extend({
			durationMs,
		}),
		z.strictObject({
			type: z.never().optional(),
			durationMs,
			lines: WeightedLinesSchema.default([]).describe(
				"Owned weighted Lines eligible when this Lifetime ends. The selected Line pays its immediate inputs atomically with its Outcomes.",
			),
		}),
	])
	.meta({
		id: "LifetimeSchema",
		description: "One active-time countdown with direct Outcomes or a weighted Line pool.",
	});
export type LifetimeSchema = typeof LifetimeSchema;
export namespace LifetimeSchema {
	export type Type = z.infer<LifetimeSchema>;
}
